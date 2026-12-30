const MAX_BYTES = 100 * 1024 * 1024;
const MAX_SECONDS = 8 * 60;

// Decode once at the model sample rate; transition to a disposable worker for inference.
export async function separateFile(file, model, { signal, onprogress, onstage }) {
  if (file.size > MAX_BYTES) throw new Error('Choose a local audio file under 100 MB for separation.');
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) throw new Error('This browser does not support local audio decoding.');
  let audio;
  const context = new AudioContext({ sampleRate: 44100 });
  try {
    audio = await context.decodeAudioData(await file.arrayBuffer());
  } catch { throw new Error('Could not decode this audio file. Try a local WAV or MP3.'); }
  finally { await context.close().catch(() => {}); }
  signal.throwIfAborted();
  if (audio.duration > MAX_SECONDS) throw new Error('Choose a track no longer than 8 minutes for separation.');
  if (audio.numberOfChannels > 2) throw new Error('Choose mono or stereo audio for separation.');
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i).slice());
  const sampleRate = audio.sampleRate;
  audio = null;
  const bytes = model.slice(0); // Keep the original bytes available for subsequent tracks.
  onstage?.('Starting separation engine…');
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./separate.worker.js', import.meta.url), { type: 'module' });
    function settle(callback, result) {
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      callback(result);
    }
    const cancel = () => settle(reject, signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) { cancel(); return; }
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') onprogress?.(data);
      else if (data.type === 'done') settle(resolve, { vocals: data.vocals, instrumental: data.instrumental });
      else if (data.type === 'error') settle(reject, new Error(data.message));
    };
    worker.onerror = () => settle(reject, new Error('Could not start the separation engine. Try a current desktop browser.'));
    worker.onmessageerror = () => settle(reject, new Error('Could not read the separation result.'));
    try { worker.postMessage({ bytes, channels, sampleRate }, [bytes, ...channels.map(ch => ch.buffer)]); }
    catch (error) { settle(reject, error); }
  });
}
