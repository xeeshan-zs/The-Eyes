import { isUnsure } from './resultCard';

export const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';
export const LIMIT = 12;

// Large photos take longest to upload. Verdicts barely change at 1600 pixels (see README).
async function shrink(file) {
  if (file.size < 1.5 * 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * ratio);
    canvas.height = Math.round(bitmap.height * ratio);
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', .9));
    return blob && blob.size < file.size ? new File([blob], file.name, { type: blob.type }) : file;
  } catch { return file; }
}

export async function analyze(file, signal, route = 'predict') {
  if (!file.type.startsWith('image/') || !file.size) throw new Error('Choose a non-empty image file.');
  if (file.size > 25 * 1024 * 1024) throw new Error('Choose an image under 25 MB.');
  const body = new FormData();
  body.append('file', await shrink(file));
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel);
  if (signal.aborted) cancel();
  const timer = setTimeout(cancel, 90000);
  try {
    const response = await fetch(API + '/' + route, { method: 'POST', body, signal: controller.signal });
    if (!response.ok) {
      if (response.status >= 500) throw new Error('The detector is unavailable. Please try again.');
      if (response.status === 413) throw new Error('Choose an image under 25 MB and 32 megapixels.');
      if (route === 'stability') throw new Error('The compression test is unavailable for this scan.');
      throw new Error('Couldn’t read this image. Try a JPG, PNG or WebP file.');
    }
    const data = await response.json();
    window.dispatchEvent(new Event('detector-answered'));
    if (route === 'predict' && (!['real','fake','ai'].includes(data.prediction?.toLowerCase()) ||
        !Number.isFinite(data.confidence))) throw new Error('Incomplete result. Please retry.');
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Analysis timed out. Please retry.');
    if (e instanceof TypeError) throw new Error('Couldn’t reach the detector. Check your connection.');
    throw e;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

// Images stay in memory unless explicitly bookmarked. Only store successful scans.
export function library(operation, scan) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('the-eyes-library', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('scans', { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('scans', operation === 'all' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('scans');
      let query;
      if (operation === 'all') query = store.getAll();
      if (operation === 'save') {
        const { id, time, file, result, sample, stability } = scan;
        store.put({ id, time, file, result, sample, stability });
      }
      if (operation === 'remove') store.delete(scan.id);
      tx.oncomplete = () => { db.close(); resolve(query?.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

export function exportCSV(scans) {
  function field(value) {
    const raw = String(value ?? '');
    const safe = /^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  const rows = [['Filename','Scanned (UTC)','Verdict','AI score (%)','Width','Height','Pipeline','Sample label','Base model SHA256','Portrait SHA256']];
  for (const {file, time, result:r, sample} of scans) {
    if (!r) continue;
    rows.push([file.name,new Date(time).toISOString(),isUnsure(r) ? 'Uncertain' :
      r.prediction === 'real' ? 'Photo' : 'AI', ((r.prediction === 'real' ? 1-r.confidence : r.confidence)*100).toFixed(2),
      ...(r.diagnostics?.dimensions || ['','']),r.local_model?.feature_version,sample,
      r.local_model?.model_sha256,r.local_model?.portrait_sha256]);
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([rows.map(row => row.map(field).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8'}));
  link.download = 'the-eyes-scans.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export const modelName = r => r.local_model?.feature_version === 'portrait-v4' ? 'Portrait + image' :
  r.local_model?.feature_version === 'native-detail-v3' ? 'Full image + detail' : 'Full image';
