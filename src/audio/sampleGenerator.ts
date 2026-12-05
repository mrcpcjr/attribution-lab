/**
 * Generates deterministic, valid RIFF/WAV PCM files in-memory so users can
 * immediately explore real Web Audio decoding, playback, waveform, spectrogram,
 * and DSP measurements without uploading an external file.
 */
function encodeStereoWav(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  softwareTag: string
): ArrayBuffer {
  const numSamples = left.length;
  const numChannels = 2;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataByteLength = numSamples * blockAlign;

  // Build LIST/INFO metadata chunk with ISFT (software) and INAM (title)
  const titleStr = 'Attribution Lab Calibration Sample\0';
  const softStr = `${softwareTag}\0`;
  const titlePad = titleStr.length % 2;
  const softPad = softStr.length % 2;
  const infoSubSize = 4 + 8 + titleStr.length + titlePad + 8 + softStr.length + softPad;
  const listChunkTotal = 8 + infoSubSize;

  const totalSize = 44 + dataByteLength + listChunkTotal;
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, totalSize - 8, true);
  writeStr(8, 'WAVE');

  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  writeStr(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, Math.round(l * 32767), true);
    view.setInt16(offset + 2, Math.round(r * 32767), true);
    offset += 4;
  }

  writeStr(offset, 'LIST');
  view.setUint32(offset + 4, infoSubSize, true);
  writeStr(offset + 8, 'INFO');
  offset += 12;

  writeStr(offset, 'INAM');
  view.setUint32(offset + 4, titleStr.length, true);
  writeStr(offset + 8, titleStr);
  offset += 8 + titleStr.length + titlePad;

  writeStr(offset, 'ISFT');
  view.setUint32(offset + 4, softStr.length, true);
  writeStr(offset + 8, softStr);

  return buffer;
}

export function createCalibrationSampleWavFile(): File {
  const sampleRate = 44100;
  const durationSec = 10;
  const totalSamples = sampleRate * durationSec;
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  // Harmonic progression + pulse + subtle high-frequency sweep for rich spectrogram detail
  const chordFreqs = [
    [110.0, 220.0, 329.63, 440.0],
    [130.81, 261.63, 392.0, 523.25],
    [146.83, 293.66, 440.0, 587.33],
    [123.47, 246.94, 369.99, 493.88],
  ];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const section = Math.min(3, Math.floor(t / 2.5));
    const freqs = chordFreqs[section];

    let harmonic = 0;
    for (let k = 0; k < freqs.length; k++) {
      const f = freqs[k];
      harmonic += Math.sin(2 * Math.PI * f * t) * (0.16 / (k + 1));
      harmonic += Math.sin(2 * Math.PI * f * 2 * t) * (0.04 / (k + 1));
    }

    // Gentle beat envelope every 0.5s
    const beatPhase = (t % 0.5) / 0.5;
    const pulseEnv = Math.exp(-beatPhase * 9);
    const bassPulse = Math.sin(2 * Math.PI * 55 * t * (1 + 0.4 * Math.exp(-beatPhase * 15))) * pulseEnv * 0.25;

    // Controlled transient click/noise burst between 4.0s and 6.0s for region inspection
    const inMidSection = t >= 4.0 && t <= 6.2;
    const shimmer = inMidSection
      ? Math.sin(2 * Math.PI * (2400 + 1800 * Math.sin(t * 2.5)) * t) * 0.08
      : 0;

    // Gentle fade in/out
    const fade =
      t < 0.08 ? t / 0.08 : t > durationSec - 0.15 ? (durationSec - t) / 0.15 : 1;

    const sampleL = (harmonic + bassPulse + shimmer * 0.9) * fade;
    const sampleR = (harmonic * 0.94 + bassPulse + shimmer * 1.1) * fade;

    left[i] = sampleL;
    right[i] = sampleR;
  }

  const wavBuffer = encodeStereoWav(
    left,
    right,
    sampleRate,
    'Attribution Lab Deterministic Test Synthesizer'
  );
  return new File([wavBuffer], 'sample-calibration-track.wav', {
    type: 'audio/wav',
    lastModified: Date.now(),
  });
}

export function createReferenceSampleWavFiles(): File[] {
  const sampleRate = 44100;
  const durationSec = 8;
  const totalSamples = sampleRate * durationSec;

  // Reference A: Warm acoustic-like low-mid harmonic profile
  const leftA = new Float32Array(totalSamples);
  const rightA = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const env = 0.6 + 0.4 * Math.sin(2 * Math.PI * 0.5 * t);
    const sig =
      Math.sin(2 * Math.PI * 110 * t) * 0.24 +
      Math.sin(2 * Math.PI * 220 * t) * 0.16 +
      Math.sin(2 * Math.PI * 330 * t) * 0.09;
    leftA[i] = sig * env;
    rightA[i] = sig * env * 0.96;
  }
  const bufA = encodeStereoWav(leftA, rightA, sampleRate, 'Reference Stem A');

  // Reference B: Brighter upper-mid dominant profile
  const leftB = new Float32Array(totalSamples);
  const rightB = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const sig =
      Math.sin(2 * Math.PI * 440 * t) * 0.16 +
      Math.sin(2 * Math.PI * 1320 * t) * 0.14 +
      Math.sin(2 * Math.PI * 3520 * t) * 0.12 +
      Math.sin(2 * Math.PI * 7200 * t) * 0.06;
    leftB[i] = sig * 0.85;
    rightB[i] = sig * 0.85;
  }
  const bufB = encodeStereoWav(leftB, rightB, sampleRate, 'Reference Stem B');

  return [
    new File([bufA], 'reference-warm-harmonic.wav', { type: 'audio/wav', lastModified: Date.now() }),
    new File([bufB], 'reference-bright-uppermid.wav', { type: 'audio/wav', lastModified: Date.now() }),
  ];
}
