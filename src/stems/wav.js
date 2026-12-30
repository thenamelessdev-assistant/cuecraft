// Float32 WAV keeps both stems aligned and preserves the mix-minus-vocals relationship.
export function encodeWav(channels, sampleRate) {
  const n = channels.length, frames = channels[0]?.length;
  if (!n || !frames || !Number.isInteger(sampleRate) || sampleRate < 1 || channels.some(ch => ch.length !== frames)) {
    throw new TypeError('Cannot encode audio with invalid channel lengths or sample rate.');
  }
  const size = n * frames * 4;
  const buffer = new ArrayBuffer(44 + size);
  const v = new DataView(buffer);
  const label = (offset, text) => { for (let i = 0; i < text.length; i++) v.setUint8(offset+i, text.charCodeAt(i)); };
  label(0, 'RIFF'); v.setUint32(4, 36 + size, true); label(8, 'WAVE');
  label(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 3, true); v.setUint16(22, n, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * n * 4, true);
  v.setUint16(32, n * 4, true); v.setUint16(34, 32, true); label(36, 'data'); v.setUint32(40, size, true);
  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (const samples of channels) {
      const sample = samples[i];
      v.setFloat32(at, Number.isFinite(sample) ? sample : 0, true);
      at += 4;
    }
  }
  return buffer;
}
