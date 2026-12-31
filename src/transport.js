// Owns the media clock and object URL; the editor receives state through update().
export function createTransport(audio, { initialPosition, duration, update, report }) {
  let position = initialPosition, ready = false, silent = false;
  let rate = 1, frame = 0, lastFrame = 0, audioUrl = '', disposed = false;
  let context = null;
  let waveformTrack = null;

  const now = () => Math.round(ready ? audio.currentTime * 1000 : position);
  const playing = () => ready ? !audio.paused : silent;
  const paint = () => update({ ms: now(), playing: playing() });
  const run = () => {
    if (!frame) {
      lastFrame = 0;
      frame = requestAnimationFrame(tick);
    }
  };

  function seek(ms) {
    const target = Math.max(0, Math.min(duration(), ms));
    if (ready) audio.currentTime = target / 1000;
    else position = target;
    paint();
  }

  function tick(stamp) {
    frame = 0;
    if (!playing()) return;
    if (!ready) {
      if (lastFrame) position += (stamp - lastFrame) * rate;
      if (position >= duration()) {
        position = duration();
        silent = false;
        paint();
        return;
      }
      lastFrame = stamp;
    }
    paint();
    frame = requestAnimationFrame(tick);
  }

  function pause() {
    silent = false;
    audio.pause();
    cancelAnimationFrame(frame);
    frame = 0;
    paint();
  }

  function toggle() {
    if (playing()) { pause(); return; }
    if (ready) {
      if (audio.ended) seek(0);
      audio.play().catch(() => report('This audio file could not play.', true));
    } else {
      if (position >= duration()) seek(0);
      silent = true;
      paint();
      run();
    }
  }

  const onplay = () => { paint(); run(); };
  audio.addEventListener('play', onplay);
  for (const event of ['pause', 'seeked', 'ended']) audio.addEventListener(event, paint);

  async function waveform(file, track) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    // Uncompressed WAVs are much larger than compressed tracks of the same duration.
    const limit = /\.wav$/i.test(file.name) ? 256 : 40;
    if (!AudioContext || file.size > limit * 1024 * 1024 || audio.duration > 900) {
      report('Audio loaded, but its waveform is unavailable (unsupported or too large).', true);
      return;
    }
    let decoder;
    try {
      decoder = new AudioContext({ sampleRate: 16000 });
      context = decoder;
      const buffer = await decoder.decodeAudioData(await file.arrayBuffer());
      if (waveformTrack !== track || disposed) return;
      const peaks = new Float32Array(1000);
      for (let channel = 0; channel < Math.min(2, buffer.numberOfChannels); channel++) {
        const data = buffer.getChannelData(channel), stride = data.length / peaks.length;
        for (let i = 0; i < peaks.length; i++) {
          const from = Math.floor(i * stride), to = Math.floor((i+1) * stride);
          for (let j = from; j < to; j += Math.max(1, Math.floor(stride/100))) peaks[i] = Math.max(peaks[i], Math.abs(data[j]));
        }
      }
      update({ peaks });
    } catch {
      if (waveformTrack === track && !disposed) report('Audio loaded, but this browser could not decode its waveform.', true);
    }
    finally {
      if (context === decoder) context = null;
      if (decoder && decoder.state !== 'closed') decoder.close().catch(() => {});
    }
  }

  function load(file, { startMs = 0, resume = false, notify = true, sameTrack = false } = {}) {
    pause();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const url = URL.createObjectURL(file);
    audioUrl = url;
    ready = false;
    position = startMs;
    // Stems share the original time axis, so keep the mix waveform as a fixed reference.
    const track = sameTrack ? waveformTrack : (waveformTrack = {});
    update(sameTrack ? { ms: startMs } : { ms: startMs, audioDuration: null, audioName: '', peaks: null });
    audio.onloadedmetadata = () => {
      if (audioUrl !== url || disposed) return;
      if (!Number.isFinite(audio.duration)) { report('This file has no usable duration.', true); return; }
      ready = true;
      audio.playbackRate = rate;
      update({ audioDuration: Math.max(1, Math.round(audio.duration * 1000)), audioName: file.name });
      const target = position;
      seek(target);
      if (notify) report('Audio loaded');
      if (resume) audio.play().catch(() => report('Press Play to resume this audio source.', true));
      if (!sameTrack) void waveform(file, track);
    };
    audio.onerror = () => {
      if (audioUrl !== url || disposed) return;
      ready = false;
      update(sameTrack ? { playing: false } : { audioDuration: null, audioName: '', peaks: null, playing: false });
      report('This browser could not load that audio format.', true);
    };
    audio.src = url;
  }

  return {
    seek, pause, toggle, load, now,
    setRate(value) { rate = value; audio.playbackRate = value; },
    dispose() {
      disposed = true;
      audio.removeEventListener('play', onplay);
      for (const event of ['pause', 'seeked', 'ended']) audio.removeEventListener(event, paint);
      audio.onloadedmetadata = audio.onerror = null;
      pause();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      context?.close().catch(() => {});
    },
  };
}
