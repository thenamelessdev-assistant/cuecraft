import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav } from '../src/stems/wav.js';

test('stem export writes interleaved float32 WAV frames without clipping', () => {
  const file = Buffer.from(encodeWav([Float32Array.of(.25, 1.25), Float32Array.of(-.5, NaN)], 44100));
  assert.equal(file.toString('ascii', 0, 4), 'RIFF');
  assert.equal(file.readUInt32LE(4), file.length-8);
  assert.equal(file.readUInt16LE(20), 3);
  assert.equal(file.readUInt16LE(22), 2);
  assert.equal(file.readUInt32LE(24), 44100);
  assert.equal(file.readUInt32LE(40), 16);
  assert.deepEqual([44, 48, 52, 56].map(offset => file.readFloatLE(offset)), [.25, -.5, 1.25, 0]);
});

test('invalid sample rates and mismatched channels are rejected', () => {
  assert.throws(() => encodeWav([Float32Array.of(1), Float32Array.of(0, 1)], 44100), /invalid/);
  assert.throws(() => encodeWav([Float32Array.of(1)], 0), /invalid/);
});
