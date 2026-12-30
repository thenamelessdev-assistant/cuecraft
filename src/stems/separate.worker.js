import separate from '@audio/neural-separate';
import { load } from '@audio/neural-runtime';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { encodeWav } from './wav.js';

self.onmessage = async ({ data: { bytes, channels, sampleRate } }) => {
  try {
    const { stems, residual } = await separate(channels, {
      model: 'scnet', targets: ['vocals'], sampleRate, step: .5,
      session: () => load(bytes, {
        backend: 'wasm', threads: 1, wasmPaths: { wasm, mjs },
        sessionOptions: { enableCpuMemArena: false, enableMemPattern: false },
      }),
      progress: ({ chunk, totalChunks }) => self.postMessage({ type: 'progress', chunk, totalChunks }),
    });
    const vocals = encodeWav(stems.vocals, sampleRate);
    const instrumental = encodeWav(residual, sampleRate);
    self.postMessage({ type: 'done', vocals, instrumental }, [vocals, instrumental]);
  } catch (error) {
    self.postMessage({ type: 'error', message: error?.message || String(error) });
  }
};
