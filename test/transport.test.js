import assert from 'node:assert/strict';
import test from 'node:test';
import { createTransport } from '../src/transport.js';

test('same-track playback keeps the mix waveform, including a late decode', async t => {
  const updates = {};
  let decoded = 0, finish;
  const previous = { window: globalThis.window, cancelAnimationFrame: globalThis.cancelAnimationFrame };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.window = { AudioContext: class {
    decodeAudioData() { decoded++; return new Promise(resolve => { finish = resolve; }); }
    close() { return Promise.resolve(); }
  } };
  const audio = Object.assign(new EventTarget(), { duration: 180, currentTime: 0, paused: true, pause() {} });
  const transport = createTransport(audio, { initialPosition: 0, duration: () => 180000, update: state => Object.assign(updates, state), report() {} });
  t.after(() => { transport.dispose(); Object.assign(globalThis, previous); });
  const mix = new File(['mix'], 'mix.mp3');
  const stem = new File(['stem'], 'vocals.wav');
  Object.defineProperty(stem, 'size', { value: 60 * 1024 * 1024 });
  transport.load(mix);
  audio.onloadedmetadata();
  await new Promise(setImmediate);
  transport.load(stem, { sameTrack: true, startMs: 65225 });
  assert.equal(updates.audioDuration, 180000);
  audio.onloadedmetadata();
  assert.equal(transport.now(), 65225);
  finish({ numberOfChannels: 1, getChannelData: () => new Float32Array(1000).fill(.5) });
  await new Promise(setImmediate);
  const peaks = updates.peaks;
  assert.equal(peaks[0], .5);
  transport.load(mix, { sameTrack: true, startMs: transport.now() });
  audio.onloadedmetadata();
  assert.equal(updates.peaks, peaks);
  assert.equal(decoded, 1);
  transport.load(new File(['new mix'], 'another.mp3'));
  assert.equal(updates.peaks, null);
});
