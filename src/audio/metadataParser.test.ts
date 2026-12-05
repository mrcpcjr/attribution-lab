import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAudioContainerMetadata } from './metadataParser';
import { createCalibrationSampleWavFile } from './sampleGenerator';
import { buildJsonReport, buildMarkdownReport } from '../utils/reportExport';
import { buildAcousticSummary, computeWaveformPeaks, mixChannelsToMono } from './dsp';

test('parseAudioContainerMetadata reads RIFF/WAVE INFO tags from generated sample WAV', async () => {
  const wavFile = createCalibrationSampleWavFile();
  const buf = await wavFile.arrayBuffer();
  const parsed = parseAudioContainerMetadata(buf, wavFile.type, wavFile.name);

  assert.equal(parsed.containerType, 'RIFF / WAVE PCM');
  assert.equal(parsed.tags['Title'], 'Attribution Lab Calibration Sample');
  assert.equal(parsed.tags['Software'], 'Attribution Lab Deterministic Test Synthesizer');
  assert.equal(parsed.c2paMarkerFound, false);
});

test('parseAudioContainerMetadata detects C2PA / JUMBF marker sequence when present', () => {
  const bytes = new Uint8Array(64);
  const header = 'RIFF\x24\x00\x00\x00WAVEjumbc2pa';
  for (let i = 0; i < header.length; i++) {
    bytes[i] = header.charCodeAt(i);
  }
  const parsed = parseAudioContainerMetadata(bytes.buffer, 'audio/wav', 'marked.wav');
  assert.equal(parsed.c2paMarkerFound, true);
});

test('report builders output neutral conclusions and explicit detector/provenance disclaimers', () => {
  const sr = 44100;
  const mono = new Float32Array(sr);
  for (let i = 0; i < sr; i++) {
    mono[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / sr);
  }
  const { summary, spectrogram, spectralSeries } = buildAcousticSummary([mono], mono, sr);
  const track = {
    id: 'test-1',
    fileName: 'test-audio.wav',
    fileSizeBytes: 88244,
    mimeType: 'audio/wav',
    lastModified: 1700000000000,
    isSynthesizedSample: false,
    channelData: [mono],
    monoData: mixChannelsToMono([mono]),
    waveformPeaks: computeWaveformPeaks(mono, 32),
    summary,
    spectrogram,
    spectralSeries,
    containerMetadata: {
      containerType: 'RIFF / WAVE PCM',
      tags: {},
      c2paMarkerFound: false,
      softwareTag: null,
      parserNotes: [],
    },
  };

  const md = buildMarkdownReport({
    generatedAt: '2026-12-05T12:00:00Z',
    neutralConclusion: 'Evidence is inconclusive.',
    additionalLimitations: 'Source DAW stems unavailable.',
    track,
    regionMeasurement: null,
    detectorResult: null,
    provenanceInput: {
      claimedOrigin: 'unknown',
      creatorOrSubmitter: '',
      productionTools: '',
      generationModelOrPrompt: '',
      sessionNotes: '',
    },
    references: [],
    annotations: [
      {
        id: 'a1',
        startSec: 0.1,
        endSec: 0.5,
        category: 'listening_note',
        note: 'Steady harmonic tone.',
        createdAt: '2026-12-05T12:00:00Z',
      },
    ],
  });

  assert.ok(md.includes('Evidence is inconclusive.'));
  assert.ok(md.includes('AI detector not connected.'));
  assert.ok(md.includes('Steady harmonic tone.'));

  const json = buildJsonReport({
    generatedAt: '2026-12-05T12:00:00Z',
    neutralConclusion: 'Provenance information was supplied by the user and has not been independently verified.',
    additionalLimitations: '',
    track,
    regionMeasurement: null,
    detectorResult: null,
    provenanceInput: {
      claimedOrigin: 'human',
      creatorOrSubmitter: 'Studio Test',
      productionTools: 'Logic Pro',
      generationModelOrPrompt: '',
      sessionNotes: '',
    },
    references: [],
    annotations: [],
  });
  const parsedJson = JSON.parse(json);
  assert.equal(parsedJson.detectorOutput.status, 'AI detector not connected.');
});
