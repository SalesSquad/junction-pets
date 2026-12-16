import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exact, reject } from '../observation-contract.mjs';

/**
 * Lens L0 — real server inference adapter (SAM3 + DINOv3, CI03 weights).
 *
 * This is the missing wire between meta-spatial and the weights receipted
 * on CI03 on 2026-12-13: it invokes infer.py (transformers route, the same
 * Sam3Model/Sam3Processor + DINOv3ViTModel path proven 2026-12-13) and
 * strictly validates what comes back against the pinned checkpoint
 * identities below. It is deliberately NOT the SAM 3.1 multiplex bundle
 * contract in observation-contract.mjs: that checkpoint is not held, so
 * results here carry their true SAM3/DINOv3 identities and are never
 * relabelled as SAM 3.1 output. Propose-only semantics are unchanged:
 * physicalIdentityVerified and actionAuthorized are always false.
 */
export const SAM3 = Object.freeze({
  id: 'facebook/sam3',
  weightsRevision: '3c879f39826c281e95690f02c7821c4de09afae7',
  checkpointSha256: '6d06f0a5f84e435071fe6603e61d0b4cc7b40e0d39d487cfd4d67d8cc11cc14a',
});
export const DINOV3 = Object.freeze({
  id: 'facebook/dinov3-vitl16-pretrain-sat493m',
  weightsRevision: 'f692fa42da72c6797b67cd73494a168d1120d3ee',
  checkpointSha256: '4e6356d992c1301b5e7c275f465e47296c5c4ad17052e262b29fc21e82ccc698',
});
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function pinMatches(pin, value) {
  return exact(value, Object.keys(pin)) &&
    Object.entries(pin).every(([k, v]) => value[k] === v);
}

export function validateServerResult(result) {
  const r = result;
  if (!exact(r, ['schemaVersion', 'inference', 'models', 'image', 'tracks', 'dino', 'timingsMs',
    'physicalIdentityVerified', 'actionAuthorized']) ||
    r.schemaVersion !== 1 || r.inference !== 'server-inference' ||
    r.physicalIdentityVerified !== false || r.actionAuthorized !== false) reject('invalid-server-result');
  if (!exact(r.models, ['sam', 'dino']) || !pinMatches(SAM3, r.models.sam) ||
    !pinMatches(DINOV3, r.models.dino)) reject('unexpected-model-pin');
  if (!exact(r.image, ['width', 'height', 'sha256']) || !HASH.test(r.image.sha256) ||
    ![r.image.width, r.image.height].every(n => Number.isSafeInteger(n) && n >= 1 && n <= 2048)) reject('invalid-result-image');
  if (!Array.isArray(r.tracks) || r.tracks.length > 16) reject('invalid-result-tracks');
  const ids = new Set();
  for (const t of r.tracks) {
    if (!exact(t, ['trackId', 'label', 'score', 'bbox', 'maskAreaPx', 'maskSha256', 'crop']) ||
      !ID.test(t.trackId) || ids.has(t.trackId) || typeof t.label !== 'string' || !t.label.trim() ||
      !Number.isFinite(t.score) || t.score < 0 || t.score > 1 ||
      !Array.isArray(t.bbox) || t.bbox.length !== 4 ||
      !t.bbox.every(n => Number.isFinite(n) && n >= 0 && n <= 1) || t.bbox[0] >= t.bbox[2] || t.bbox[1] >= t.bbox[3] ||
      !Number.isSafeInteger(t.maskAreaPx) || t.maskAreaPx < 0 || !HASH.test(t.maskSha256) ||
      !exact(t.crop, ['sha256', 'width', 'height', 'mimeType']) || !HASH.test(t.crop.sha256) ||
      t.crop.mimeType !== 'image/png') reject('invalid-result-track');
    ids.add(t.trackId);
  }
  if (!exact(r.dino, ['similarity', 'embeddingDim']) ||
    !(r.dino.similarity === null || (Number.isFinite(r.dino.similarity) && r.dino.similarity >= -1 && r.dino.similarity <= 1)) ||
    !Number.isSafeInteger(r.dino.embeddingDim) || r.dino.embeddingDim < 1) reject('invalid-result-dino');
  if (typeof r.timingsMs !== 'object' || r.timingsMs === null ||
    !Number.isSafeInteger(r.timingsMs.totalMs) || r.timingsMs.totalMs < 0) reject('invalid-result-timings');
  return r;
}

function defaultRunner(command, args) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; if (out.length > 65536) child.kill(); });
    child.stderr.on('data', d => { err += d; if (err.length > 65536) child.kill(); });
    child.on('error', rejectPromise);
    child.on('close', code => code === 0
      ? resolvePromise(out)
      : rejectPromise(Object.assign(new Error('inference-process-failed'), { code: 'inference-process-failed', stderr: err.slice(-2000) })));
  });
}

/**
 * One end-to-end call: image + text prompts -> real SAM3 masks and a
 * DINOv3 embedding (plus cosine similarity when a reference image is
 * given). The Python worker owns the weights; this adapter owns the
 * contract. `runner` is injectable for tests.
 */
export async function runServerInference({
  imagePath, prompts, referencePath = null, workDir,
  pythonPath, samDir, dinoDir, runner = defaultRunner,
} = {}) {
  if (typeof imagePath !== 'string' || !imagePath || typeof workDir !== 'string' || !workDir ||
    typeof pythonPath !== 'string' || !pythonPath || typeof samDir !== 'string' || !samDir ||
    typeof dinoDir !== 'string' || !dinoDir || !Array.isArray(prompts) ||
    prompts.length < 1 || prompts.length > 4 ||
    !prompts.every(p => typeof p === 'string' && p.trim() && p.length <= 80)) reject('invalid-inference-request');
  const script = resolve(dirname(fileURLToPath(import.meta.url)), 'infer.py');
  const args = [script, '--sam-dir', samDir, '--dino-dir', dinoDir,
    '--image', imagePath, '--prompts', prompts.join(','), '--out', workDir];
  if (referencePath) args.push('--reference', referencePath);
  await runner(pythonPath, args);
  const result = JSON.parse(await readFile(resolve(workDir, 'result.json'), 'utf8'));
  return validateServerResult(result);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2), options = {};
    for (let i = 0; i < args.length; i += 2) {
      if (!['--image', '--prompts', '--reference', '--out', '--python', '--sam-dir', '--dino-dir'].includes(args[i]) || !args[i + 1]) reject('invalid-arguments');
      options[args[i].slice(2)] = args[i + 1];
    }
    if (!options.image || !options.prompts || !options.out || !options.python || !options['sam-dir'] || !options['dino-dir']) reject('missing-arguments');
    const result = await runServerInference({
      imagePath: options.image, prompts: options.prompts.split(','), referencePath: options.reference ?? null,
      workDir: options.out, pythonPath: options.python, samDir: options['sam-dir'], dinoDir: options['dino-dir'],
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ status: 'rejected', code: error.code ?? 'inference-failed' }));
    process.exitCode = 2;
  }
}
