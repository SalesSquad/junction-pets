#!/usr/bin/env python3
"""Synthetic oracle scenes for Lens L0 (known ground truth, no real data).

Scene A (512x512, black background): red circle bbox (90,90)-(300,300),
blue rectangle (320,300)-(470,450), yellow rectangle (350,60)-(480,180).
Scene B: scene A shifted ~8 px (same scene, DINO positive pair).
Scene C: different scene (green triangles on dark blue).
Writes oracle-a.png, oracle-b.png, oracle-c.png and ground-truth.json.
"""
import json, os, sys
from PIL import Image, ImageDraw

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
os.makedirs(OUT, exist_ok=True)


def scene(shift=0, variant=False):
    img = Image.new("RGB", (512, 512), (10, 10, 40) if variant else (0, 0, 0))
    d = ImageDraw.Draw(img)
    if variant:
        d.polygon([(100, 400), (220, 180), (340, 400)], fill=(0, 200, 0))
        d.polygon([(300, 120), (380, 30), (460, 120)], fill=(0, 160, 0))
    else:
        s = shift
        d.ellipse([90 + s, 90 + s, 300 + s, 300 + s], fill=(255, 0, 0))
        d.rectangle([320 + s, 300 + s, 470 + s, 450 + s], fill=(0, 0, 255))
        d.rectangle([350 + s, 60 + s, 480 + s, 180 + s], fill=(255, 255, 0))
    return img


scene(0).save(os.path.join(OUT, "oracle-a.png"))
scene(8).save(os.path.join(OUT, "oracle-b.png"))
scene(0, variant=True).save(os.path.join(OUT, "oracle-c.png"))
gt = {
    "image": {"width": 512, "height": 512},
    "objects": [
        {"label": "red circle", "prompt": "red circle",
         "bboxPx": [90, 90, 300, 300], "maskAreaPxApprox": 34636},
        {"label": "blue rectangle", "prompt": "blue rectangle",
         "bboxPx": [320, 300, 470, 450], "maskAreaPxApprox": 22500},
    ],
    "dinoPairs": [
        {"a": "oracle-a.png", "b": "oracle-b.png", "relation": "same-scene-shifted"},
        {"a": "oracle-a.png", "b": "oracle-c.png", "relation": "different-scene"},
    ],
}
with open(os.path.join(OUT, "ground-truth.json"), "w") as f:
    json.dump(gt, f, indent=2)
print(json.dumps({"status": "ok", "out": OUT}))
