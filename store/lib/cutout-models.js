// AI models for automatic garment cut-outs. They run in the admin's browser (public/admin/cutout-worker.js);
// the server only keeps a verified copy on the data disk and hands it to signed-in admins.
// Both come from the rembg project's releases: silueta (person matte, Apache-2.0, U²-Net family)
// and u2net_cloth_seg (clothing segmentation, MIT).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { HttpError } from './util.js';

const BASE = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/';
export const MODELS = {
  'silueta.onnx': { size: 44173029, sha256: '75da6c8d2f8096ec743d071951be73b4a8bc7b3e51d9a6625d63644f90ffeedb' },
  'u2net_cloth_seg.onnx': { size: 176194565, sha256: '6d2cbc27bfbdc989e1fd325656d65902ecc6a3ccbe94b2d3655ec114efcb128e' },
};
const dir = () => path.join(config.dataDir, 'models');
const pending = new Map();

async function download(name) {
  const { size, sha256 } = MODELS[name];
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = path.join(dir(), `${name}.${process.pid}.part`);
  const res = await fetch(BASE + name, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new HttpError(502, 'Could not download the cut-out model. Try again later.');
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(tmp);
  let got = 0;
  try {
    for await (const chunk of res.body) {
      got += chunk.length;
      if (got > size) throw new Error('too big');
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
    }
    await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
    if (got !== size || hash.digest('hex') !== sha256) throw new Error('checksum mismatch');
    fs.renameSync(tmp, path.join(dir(), name));
  } catch (err) {
    out.destroy(); fs.rmSync(tmp, { force: true });
    throw err instanceof HttpError ? err : new HttpError(502, 'The cut-out model download failed its safety check. Try again later.');
  }
}

/** Path to a verified model file, downloading it once on first use. */
export async function modelPath(name) {
  if (!Object.hasOwn(MODELS, name)) throw new HttpError(404, 'Not found.');
  const file = path.join(dir(), name);
  if (fs.existsSync(file) && fs.statSync(file).size === MODELS[name].size) return file;
  if (!pending.has(name)) pending.set(name, download(name).finally(() => pending.delete(name)));
  await pending.get(name);
  return file;
}
