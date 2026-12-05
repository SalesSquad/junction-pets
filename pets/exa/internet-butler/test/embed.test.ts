import { test } from "node:test";
import assert from "node:assert/strict";
import { copyText, dictationNote, isEmbedded } from "../src/ui/embed.ts";

test("embedded: the marker in the address, or a page that is not its own top window", () => {
  const top = {};
  assert.equal(isEmbedded("?embed=collection", { self: top, top }), true);
  assert.equal(isEmbedded("?q=late+flight&run=1", { self: top, top }), false);
  assert.equal(isEmbedded("", { self: {}, top }), true);
  assert.equal(isEmbedded("", { self: top, get top(): unknown { throw new Error("blocked"); } }), true);
});

test("dictation note: inside a frame the microphone refusal says where dictation works", () => {
  assert.match(dictationNote("microphone permission was not given", true)!, /own tab/);
  assert.equal(dictationNote("microphone permission was not given", false), "microphone permission was not given");
  assert.equal(dictationNote("no-speech", true), "no-speech");
  assert.equal(dictationNote(undefined, true), undefined);
});


// Model the focus/selection effects of the fallback, not clipboard permission.
function mockClipboard(t: import("node:test").TestContext, mode: "async" | "copy" | "fail-select" | "fail-copy" | "false-copy") {
  const savedDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const body = { append(el: unknown) { mounted = el; } };
  const oldAnchor = { isConnected: true }, oldFocus = { isConnected: true }, changed = {};
  let focused: unknown;
  const selection = {
    anchorNode: oldAnchor, anchorOffset: 8, focusNode: oldFocus, focusOffset: 2,
    setBaseAndExtent(a: object, ao: number, f: object, fo: number) {
      Object.assign(this, { anchorNode: a, anchorOffset: ao, focusNode: f, focusOffset: fo });
    },
  };
  const editor = { isConnected: true, focus(opts: { preventScroll: boolean }) {
    assert.deepEqual(opts, { preventScroll: true }); focused = editor;
  } };
  focused = editor;
  let mounted: unknown;
  const box = {
    value: "", style: {}, setAttribute() {},
    select() {
      focused = box;
      selection.setBaseAndExtent(changed, 0, changed, 1);
      if (mode === "fail-select") throw Error("select unavailable");
    },
    remove() { mounted = undefined; if (focused === box) focused = body; },
  };
  let copy = "";
  const document = {
    body, createElement: () => box, getSelection: () => selection,
    get activeElement() { return focused; },
    execCommand(command: string) {
      assert.equal(command, "copy");
      assert.equal(focused, box);
      if (mode === "fail-copy") throw Error("copy unavailable");
      if (mode === "false-copy") return false;
      copy = box.value;
      return true;
    },
  };
  const navigator = { clipboard: { async writeText(text: string) {
    if (mode !== "async") throw Error("clipboard is not delegated");
    copy = text;
  } } };
  Object.defineProperty(globalThis, "document", { value: document, configurable: true });
  Object.defineProperty(globalThis, "navigator", { value: navigator, configurable: true });
  t.after(() => {
    if (savedDocument) Object.defineProperty(globalThis, "document", savedDocument);
    else Reflect.deleteProperty(globalThis, "document");
    if (savedNavigator) Object.defineProperty(globalThis, "navigator", savedNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
  });
  return { check(expected: string) {
    assert.equal(copy, expected);
    assert.equal(mounted, undefined, "temporary textarea must be removed");
    assert.equal(focused, editor, "return focus to the prior keyboard target");
    assert.equal(selection.anchorNode, oldAnchor);
    assert.equal(selection.anchorOffset, 8);
    assert.equal(selection.focusNode, oldFocus);
    assert.equal(selection.focusOffset, 2);
  } };
}

test("async clipboard success leaves focus and selection alone", async t => {
  const fixture = mockClipboard(t, "async");
  assert.equal(await copyText("synthetic"), true);
  fixture.check("synthetic");
});

test("embedded copy fallback restores focus and backwards selection", async t => {
  const fixture = mockClipboard(t, "copy");
  assert.equal(await copyText("synthetic"), true);
  fixture.check("synthetic");
});

for (const mode of ["fail-select", "fail-copy", "false-copy"] as const) test(`copy fallback cleans up after ${mode}`, async t => {
  const fixture = mockClipboard(t, mode);
  assert.equal(await copyText("synthetic"), false);
  fixture.check("");
});
