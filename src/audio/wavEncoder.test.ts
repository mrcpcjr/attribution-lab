import test from 'node:test';
import assert from 'node:assert/strict';
import { encodePcmChunksToWavBuffer } from './wavEncoder';
import { parseAudioContainerMetadata } from './metadataParser';

test('encodePcmChunksToWavBuffer creates valid RIFF/WAVE PCM with readable LIST/INFO provenance tags', () => {
  const sr = 48000;
  const c1 = new Float32Array(2400);
  const c2 = new Float32Array(2400);
  for (let i = 0; i < 2400; i++) {
    c1[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
    c2[i] = -0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
  }

  const buf = encodePcmChunksToWavBuffer([c1], [c2], sr, {
    title: 'Captured YouTube Clip',
    software: 'Attribution Lab Lossless Tab Capture',
    comment: 'Source URL: https://www.youtube.com/watch?v=jNQXAC9IVRw',
  });

  const view = new DataView(buf);
  assert.equal(String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)), 'RIFF');
  assert.equal(view.getUint32(24, true), 48000);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(40, true), 2400 * 4);

  const meta = parseAudioContainerMetadata(buf, 'audio/wav', 'tab-capture.wav');
  assert.equal(meta.containerType, 'RIFF / WAVE PCM');
  assert.equal(meta.tags['Title'], 'Captured YouTube Clip');
  assert.equal(meta.tags['Software'], 'Attribution Lab Lossless Tab Capture');
  assert.ok(meta.tags['Comments']?.includes('https://www.youtube.com/watch?v=jNQXAC9IVRw'));
});
