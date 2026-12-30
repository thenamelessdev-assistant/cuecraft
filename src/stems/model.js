// Pin the exact MIT-licensed audiojs SCNet export; the model is never fetched at startup.
export const MODEL = {
  url: 'https://huggingface.co/audiojs/scnet/resolve/e71bcdb42bce1d62b7fae25ba90fcbcf90f73f46/scnet.int8.onnx',
  size: 12900277,
  sha256: '98228931494151762a1c4ab1ec7899a894b1f81fd4a509921a9d2f9bacc50845',
};
const openCache = async () => {
  try { return await globalThis.caches?.open('cuecraft-vocal-model-v1'); }
  catch { return undefined; } // Private browsing can block persistent storage.
};

export async function modelIsCached() { return !!(await (await openCache())?.match(MODEL.url)); }
export async function removeModel() { await (await openCache())?.delete(MODEL.url); }

async function verify(bytes) {
  if (bytes.byteLength !== MODEL.size) throw new Error('The model download was incomplete. Please try again.');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  if (Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('') !== MODEL.sha256) {
    throw new Error('Model verification failed. Please try downloading it again.');
  }
  return bytes;
}

export async function getModel({ signal, onprogress, download = false } = {}) {
  const cache = await openCache();
  const cached = await cache?.match(MODEL.url);
  if (cached) {
    try {
      const bytes = await verify(await cached.arrayBuffer());
      signal?.throwIfAborted();
      return { bytes, stored: true };
    } catch (error) {
      if (signal?.aborted) throw error;
      await cache.delete(MODEL.url);
    }
  }
  if (!download) throw new Error('The cached model is no longer available. Download it again to continue.');
  const response = await fetch(MODEL.url, { signal });
  if (!response.ok || !response.body) throw new Error('Could not download the model. Check your connection and retry.');
  const reader = response.body.getReader();
  const bytes = new Uint8Array(MODEL.size);
  let loaded = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (loaded + value.byteLength > bytes.byteLength) throw new Error('Unexpected model size.');
      bytes.set(value, loaded);
      loaded += value.byteLength;
      onprogress?.(loaded / MODEL.size);
    }
    if (loaded !== MODEL.size) throw new Error('The model download was incomplete. Please try again.');
  } finally { await reader.cancel().catch(() => {}); }
  await verify(bytes.buffer);
  signal?.throwIfAborted();
  let stored = false;
  try {
    if (cache) { await cache.put(MODEL.url, new Response(bytes)); stored = true; }
  } catch { /* Allow separation in the current tab if the storage quota is low. */ }
  return { bytes: bytes.buffer, stored };
}
