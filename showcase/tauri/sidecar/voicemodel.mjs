// The speech model for voice on Windows and Linux: NVIDIA Parakeet TDT 0.6B v3, int8 ONNX export (CC-BY-4.0,
// huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx), pinned to one commit and checked by SHA-256.
// Downloaded once into the user's local app data; interrupted downloads resume where they stopped.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { dataPaths } from './datadir.mjs';

// The commit is pinned, and it has to be a commit that still exists: the export was rewritten in place on 1 Jan 2027
// (new encoder and decoder, 636 MB and 23.5 MB, the vocabulary unchanged), and the commit this file used to name now
// answers 404 for every file, so a fresh install could not download its recogniser at all. Sizes and SHA-256 below
// were taken from the files as downloaded from this commit.
export const MODEL = {
  id: 'parakeet-tdt-0.6b-v3-int8',
  base: 'https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx/resolve/14bad591109f9512ad41f964d38c55b3c5d4a67e/',
  files: [
    { name: 'encoder-model.int8.onnx', size: 636386400, sha256: '9aae7296cc0207f48dab8f983a8a359ec21cf7bdc224d0e70af1a817681cc441' },
    { name: 'decoder_joint-model.int8.onnx', size: 23543873, sha256: '4a4a463225c6fb65618ce2d26b4a38e825a372a170b7dcbc1cd23a3e6d6dc5b0' },
    { name: 'vocab.txt', size: 93939, sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d' },
  ],
};

// The Unified export of the same 0.6B family: better on the names and acronyms the TDT model splits into ordinary
// words, and its own streaming decode. Licensed by NVIDIA under the NVIDIA Open Model License; the weights are
// downloaded from Hugging Face, never shipped with the app. Sizes and SHA-256 are from the files as downloaded from
// this commit, which is pinned because an export can be rewritten in place (see MODEL above).
export const UNIFIED = {
  id: 'parakeet-unified-0.6b-int8',
  base: 'https://huggingface.co/laniakita/parakeet-unified-en-0.6b-ONNX/resolve/7516e8f6b926df4cb271f27ae02747fb2ab69040/',
  files: [
    { name: 'encoder.int8.onnx', size: 42606669, sha256: 'c81adfab77634e00c1668a221a14f244c5fb3409e7c14eeebaf6ac963425910f' },
    { name: 'encoder.int8.onnx.data', size: 611491584, sha256: '3d54dd04646c15677bd2844a84df3770b12cc1ce183481f7b6e0def31c92114a' },
    { name: 'decoder_joint.int8.onnx', size: 8995064, sha256: '7f76ad5f35035f25630075699c6c942a2c0c05ff42cb398f966f3c256d148e1e' },
    { name: 'tokenizer.model', size: 251056, sha256: '07d4e5a63840a53ab2d4d106d2874768143fb3fbdd47938b3910d2da05bfb0a9' },
  ],
};

/** Every recogniser this app can run, the better one first. */
export const MODELS = [UNIFIED, MODEL];

/**
 * Which recogniser to use. `config.voiceModel` ('unified' or 'tdt') settles it; otherwise Unified when it is already
 * downloaded, then the TDT one when that is, and Unified for a fresh download. A half-downloaded model is never
 * chosen over one that is complete, so a broken download cannot leave him without a recogniser.
 */
export function chooseModel(config = {}) {
  const want = config?.voiceModel === 'tdt' ? MODEL : config?.voiceModel === 'unified' ? UNIFIED : null;
  if (want) return want;
  if (isReady(modelDir(UNIFIED), UNIFIED)) return UNIFIED;
  if (isReady(modelDir(MODEL), MODEL)) return MODEL;
  return UNIFIED;
}

export const totalBytes = (model = MODEL) => model.files.reduce((n, f) => n + f.size, 0);
export const sizeLabel = (model = MODEL) => `${Math.round(totalBytes(model) / 1e6)} MB`;

export function modelDir(model = MODEL) {
  const root = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Jarvis') : dataPaths().dir;
  return path.join(root, 'models', model.id);
}

const READY = 'ready.json';

/** Downloaded and verified: the marker is written only after every file's checksum matched. */
export function isReady(dir, model = MODEL) {
  try {
    if (JSON.parse(readFileSync(path.join(dir, READY), 'utf8')).id !== model.id) return false;
    return model.files.every((f) => statSync(path.join(dir, f.name)).size === f.size);
  } catch { return false; }
}

async function sha256(file) {
  const h = createHash('sha256');
  await pipeline(createReadStream(file), h);
  return h.digest('hex');
}

const fail = (code, message) => Object.assign(new Error(message), { code });

/**
 * Fetches every missing file, verifies it and writes the ready marker.
 * onProgress({ done, total }) runs often; throttle it in the caller.
 * Errors carry a code: 'disk' (not enough space), 'checksum', 'network' or 'aborted'.
 */
export async function downloadModel(dir, { model = MODEL, onProgress = () => {}, signal, fetchImpl = fetch, retries = 4, retryDelay = 2000 } = {}) {
  await fs.mkdir(dir, { recursive: true });
  const total = totalBytes(model);
  const have = async (f) => {
    for (const p of [path.join(dir, f.name), path.join(dir, `${f.name}.part`)]) {
      try { return Math.min((await fs.stat(p)).size, f.size); } catch {}
    }
    return 0;
  };
  const counts = await Promise.all(model.files.map(have));
  let done = counts.reduce((a, b) => a + b, 0);
  try {
    const free = await fs.statfs(dir);
    // Room for what's left plus a little slack.
    if (free.bavail * free.bsize < total - done + 50e6) throw fail('disk', `Not enough free disk space: the voice model needs ${sizeLabel(model)}.`);
  } catch (e) { if (e.code === 'disk') throw e; }
  onProgress({ done, total });

  for (const f of model.files) {
    const final = path.join(dir, f.name), part = `${final}.part`;
    if (existsSync(final) && statSync(final).size === f.size) {
      if (await sha256(final) === f.sha256) continue;
      await fs.rm(final, { force: true });
      done -= f.size; onProgress({ done, total });
    }
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw fail('aborted', 'Download stopped.');
      let start = 0;
      try { start = (await fs.stat(part)).size; } catch {}
      if (start > f.size) { await fs.rm(part, { force: true }); done -= start; start = 0; }
      try {
        if (start < f.size) {
          const res = await fetchImpl(model.base + f.name, { headers: start ? { Range: `bytes=${start}-` } : {}, signal, redirect: 'follow' });
          // 206: resuming. 200: the server sent it all, so start over. 416: what's there is already complete or wrong.
          if (res.status === 416) { await fs.rm(part, { force: true }); done -= start; onProgress({ done, total }); throw fail('network', 'Range not satisfiable'); }
          if (!res.ok || !res.body) throw fail('network', `HTTP ${res.status}`);
          const resumed = res.status === 206 && start > 0;
          if (!resumed && start) { done -= start; start = 0; }
          // Each chunk is written before the next is read, so a dropped connection keeps everything that arrived.
          const fh = await fs.open(part, resumed ? 'a' : 'w');
          try {
            for await (const chunk of res.body) { await fh.write(chunk); done += chunk.length; onProgress({ done, total }); }
          } finally { await fh.close(); }
        }
        if ((await fs.stat(part)).size !== f.size) throw fail('network', 'Download ended early');
        if (await sha256(part) !== f.sha256) {
          await fs.rm(part, { force: true });
          done -= f.size; onProgress({ done, total });
          throw fail('checksum', `${f.name} didn't match its checksum`);
        }
        await fs.rename(part, final);
        break;
      } catch (e) {
        if (signal?.aborted || e.name === 'AbortError') throw fail('aborted', 'Download stopped.');
        if (attempt >= retries) throw e.code === 'checksum' ? e : fail('network', `Couldn't download the voice model (${e.message}).`);
        await new Promise((r) => setTimeout(r, retryDelay * (attempt + 1)));
      }
    }
  }
  await fs.writeFile(path.join(dir, READY), JSON.stringify({ id: model.id, at: new Date().toISOString() }));
  onProgress({ done: total, total });
}
