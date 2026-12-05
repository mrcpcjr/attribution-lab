import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAcousticSummary,
  computeAmplitudeAndClipping,
  computeFeatureComparison,
  computeSpectralAnalysis,
  computeWaveformPeaks,
  formatTimestamp,
  linearToDbfs,
  measureAudioRegion,
  radix2Fft,
} from './dsp';

test('linearToDbfs returns expected dBFS values and clamps silence', () => {
  assert.ok(Math.abs(linearToDbfs(1.0) - 0) < 1e-6);
  assert.ok(Math.abs(linearToDbfs(0.5) - -6.0206) < 1e-3);
  assert.equal(linearToDbfs(0), -120);
});

test('radix2Fft detects pure sine bin accurately', () => {
  const fftSize = 1024;
  const sampleRate = 44100;
  const targetBin = 20;
  const freq = (targetBin * sampleRate) / fftSize;

  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    real[i] = Math.sin((2 * Math.PI * freq * i) / sampleRate);
  }

  radix2Fft(real, imag);

  let peakBin = 0;
  let peakMag = 0;
  for (let b = 0; b < fftSize / 2; b++) {
    const mag = Math.hypot(real[b], imag[b]);
    if (mag > peakMag) {
      peakMag = mag;
      peakBin = b;
    }
  }
  assert.equal(peakBin, targetBin);
});

test('computeAmplitudeAndClipping counts clipped samples and contiguous events', () => {
  const ch = new Float32Array([0.1, 0.9995, 1.0, 1.0, 0.2, 0.9991, 0.3, -1.0, -1.0]);
  const res = computeAmplitudeAndClipping([ch]);
  assert.equal(res.clippedSamples, 6);
  // Two contiguous runs of >=2 samples: indices [1..3] and [7..8]
  assert.equal(res.clippingEvents, 2);
  assert.ok(Math.abs(res.peakDbfs - 0) < 1e-3);
});

test('computeSpectralAnalysis finds centroid near sine frequency and low flatness for tonal signal', () => {
  const sampleRate = 44100;
  const durationSec = 1.0;
  const n = sampleRate * durationSec;
  const mono = new Float32Array(n);
  const toneHz = 1000;
  for (let i = 0; i < n; i++) {
    mono[i] = 0.5 * Math.sin((2 * Math.PI * toneHz * i) / sampleRate);
  }

  const spectral = computeSpectralAnalysis(mono, sampleRate);
  assert.ok(Math.abs(spectral.centroidMeanHz - toneHz) < 120);
  assert.ok(spectral.flatnessMean < 0.15);
  assert.ok(spectral.bandEnergies.lowMidPct > 90);
});

test('measureAudioRegion isolates distinct temporal segments accurately', () => {
  const sampleRate = 16000;
  const mono = new Float32Array(sampleRate * 2); // 2 seconds
  // First second: quiet 300 Hz; Second second: louder 3000 Hz
  for (let i = 0; i < sampleRate; i++) {
    mono[i] = 0.1 * Math.sin((2 * Math.PI * 300 * i) / sampleRate);
  }
  for (let i = sampleRate; i < sampleRate * 2; i++) {
    mono[i] = 0.6 * Math.sin((2 * Math.PI * 3000 * i) / sampleRate);
  }

  const r1 = measureAudioRegion([mono], mono, sampleRate, 0.1, 0.9);
  const r2 = measureAudioRegion([mono], mono, sampleRate, 1.1, 1.9);

  assert.ok(r2.rmsDbfs > r1.rmsDbfs + 10);
  assert.ok(r2.centroidMeanHz > r1.centroidMeanHz + 1500);
});

test('computeFeatureComparison yields high similarity for identical summaries and lower for shifted bands', () => {
  const sr = 44100;
  const lowTone = new Float32Array(sr);
  const highTone = new Float32Array(sr);
  for (let i = 0; i < sr; i++) {
    lowTone[i] = 0.4 * Math.sin((2 * Math.PI * 150 * i) / sr);
    highTone[i] = 0.4 * Math.sin((2 * Math.PI * 4500 * i) / sr);
  }
  const sLow = buildAcousticSummary([lowTone], lowTone, sr).summary;
  const sHigh = buildAcousticSummary([highTone], highTone, sr).summary;

  const sameCmp = computeFeatureComparison(sLow, sLow);
  const diffCmp = computeFeatureComparison(sLow, sHigh);

  assert.ok(sameCmp.bandEnergyCosineSimilarity > 0.999);
  assert.ok(diffCmp.bandEnergyCosineSimilarity < 0.1);
});

test('computeWaveformPeaks and formatTimestamp produce deterministic outputs', () => {
  const peaks = computeWaveformPeaks(new Float32Array([-0.8, 0.4, 0.9, -0.2]), 2);
  assert.equal(peaks.length, 2);
  assert.ok(Math.abs(peaks[0].min - -0.8) < 1e-5);
  assert.ok(Math.abs(peaks[1].max - 0.9) < 1e-5);
  assert.equal(formatTimestamp(65.25), '01:05.25');
});
