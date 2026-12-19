// Main-thread side of the automatic garment cut-out (the heavy work runs in cutout-worker.js).
let worker, seq = 0;
const jobs = new Map();

function getWorker() {
  if (!worker) {
    worker = new Worker('/admin/cutout-worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => {
      const job = jobs.get(data.id);
      if (!job) return;
      if (data.progress) return job.onProgress?.(data.progress);
      jobs.delete(data.id);
      data.error ? job.reject(new Error(data.error)) : job.resolve(data.blob);
    };
    worker.onerror = (e) => { for (const j of jobs.values()) j.reject(new Error(e.message || 'Cut-out failed.')); jobs.clear(); worker = null; };
  }
  return worker;
}

/** Image file / Blob / same-origin URL → transparent WebP Blob of just the clothes
    (frame: a whole-photo mask of where the clothes are, for the shop's fabric preview). */
export async function autoCutout(source, onProgress, part = 'all', frame = false) {
  const blob = typeof source === 'string' ? await (await fetch(source, { credentials: 'same-origin' })).blob() : source;
  const bitmap = await createImageBitmap(blob);
  const id = ++seq;
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject, onProgress });
    getWorker().postMessage({ id, bitmap, part, frame }, [bitmap]);
  });
}

/** True when the image already has real transparency (a ready-made cut-out). */
export async function hasTransparency(file) {
  if (!/png|webp/.test(file.type)) return false;
  const bm = await createImageBitmap(file);
  const k = Math.min(1, 256 / Math.max(bm.width, bm.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(bm.width * k)), Math.max(1, Math.round(bm.height * k)));
  const g = c.getContext('2d'); g.drawImage(bm, 0, 0, c.width, c.height); bm.close();
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let clear = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 200) clear++;
  return clear > d.length / 4 * 0.05;
}
