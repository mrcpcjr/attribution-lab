import type {
  AcousticSummary,
  FeatureComparisonResult,
  FrequencyBandDistribution,
  RegionMeasurement,
  SpectralFrameMetric,
  SpectrogramData,
  WaveformBucket,
} from '../types/analysis';

const MIN_DBFS = -120;
const EPSILON = 1e-12;

export function linearToDbfs(amplitude: number): number {
  if (!Number.isFinite(amplitude) || amplitude <= 0) {
    return MIN_DBFS;
  }
  const db = 20 * Math.log10(amplitude);
  return Math.max(MIN_DBFS, db);
}

/**
 * In-place iterative Cooley-Tukey radix-2 FFT.
 * `real` and `imag` must have identical power-of-two lengths.
 */
export function radix2Fft(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  if (n <= 1 || (n & (n - 1)) !== 0) {
    throw new Error(`FFT length must be a power of 2 greater than 1 (received ${n}).`);
  }

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;

      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Butterfly stages
  for (let size = 2; size <= n; size <<= 1) {
    const halfSize = size >> 1;
    const angleStep = (-2 * Math.PI) / size;
    const wStepReal = Math.cos(angleStep);
    const wStepImag = Math.sin(angleStep);

    for (let start = 0; start < n; start += size) {
      let wReal = 1;
      let wImag = 0;
      for (let k = 0; k < halfSize; k++) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + halfSize;

        const tReal = wReal * real[oddIdx] - wImag * imag[oddIdx];
        const tImag = wReal * imag[oddIdx] + wImag * real[oddIdx];

        real[oddIdx] = real[evenIdx] - tReal;
        imag[oddIdx] = imag[evenIdx] - tImag;
        real[evenIdx] += tReal;
        imag[evenIdx] += tImag;

        const nextWReal = wReal * wStepReal - wImag * wStepImag;
        wImag = wReal * wStepImag + wImag * wStepReal;
        wReal = nextWReal;
      }
    }
  }
}

export function createHannWindow(size: number): Float32Array {
  const win = new Float32Array(size);
  if (size <= 1) {
    win.fill(1);
    return win;
  }
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return win;
}

export function mixChannelsToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) {
    return new Float32Array(0);
  }
  if (channels.length === 1) {
    return new Float32Array(channels[0]);
  }
  const length = channels[0].length;
  const mono = new Float32Array(length);
  const scale = 1 / channels.length;
  for (let i = 0; i < length; i++) {
    let sum = 0;
    for (let c = 0; c < channels.length; c++) {
      sum += channels[c][i];
    }
    mono[i] = sum * scale;
  }
  return mono;
}

export function computeWaveformPeaks(mono: Float32Array, bucketCount: number): WaveformBucket[] {
  const count = Math.max(1, Math.floor(bucketCount));
  if (mono.length === 0) {
    return Array.from({ length: count }, () => ({ min: 0, max: 0 }));
  }
  const peaks: WaveformBucket[] = new Array(count);
  const samplesPerBucket = mono.length / count;

  for (let b = 0; b < count; b++) {
    const start = Math.floor(b * samplesPerBucket);
    const end = Math.min(mono.length, Math.max(start + 1, Math.floor((b + 1) * samplesPerBucket)));
    let min = 1;
    let max = -1;
    for (let i = start; i < end; i++) {
      const s = mono[i];
      if (s < min) min = s;
      if (s > max) max = s;
    }
    peaks[b] = { min, max };
  }
  return peaks;
}

export function computeAmplitudeAndClipping(
  channels: Float32Array[],
  startSample = 0,
  endSample?: number,
  clipThreshold = 0.999
): {
  rmsDbfs: number;
  peakDbfs: number;
  crestFactorDb: number;
  clippedSamples: number;
  clippingEvents: number;
  sampleCount: number;
} {
  if (channels.length === 0 || channels[0].length === 0) {
    return {
      rmsDbfs: MIN_DBFS,
      peakDbfs: MIN_DBFS,
      crestFactorDb: 0,
      clippedSamples: 0,
      clippingEvents: 0,
      sampleCount: 0,
    };
  }

  const totalLen = channels[0].length;
  const start = Math.max(0, Math.min(totalLen, Math.floor(startSample)));
  const end = Math.max(start, Math.min(totalLen, Math.floor(endSample ?? totalLen)));
  const sampleCount = end - start;

  if (sampleCount <= 0) {
    return {
      rmsDbfs: MIN_DBFS,
      peakDbfs: MIN_DBFS,
      crestFactorDb: 0,
      clippedSamples: 0,
      clippingEvents: 0,
      sampleCount: 0,
    };
  }

  let sumSq = 0;
  let peak = 0;
  let clippedSamples = 0;
  let clippingEvents = 0;

  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c];
    let inClipRun = false;
    let runLength = 0;

    for (let i = start; i < end; i++) {
      const absVal = Math.abs(ch[i]);
      sumSq += absVal * absVal;
      if (absVal > peak) {
        peak = absVal;
      }
      if (absVal >= clipThreshold) {
        clippedSamples++;
        runLength++;
        if (!inClipRun && runLength >= 2) {
          inClipRun = true;
          clippingEvents++;
        }
      } else {
        inClipRun = false;
        runLength = 0;
      }
    }
  }

  const rms = Math.sqrt(sumSq / (sampleCount * channels.length));
  const rmsDbfs = linearToDbfs(rms);
  const peakDbfs = linearToDbfs(peak);
  const crestFactorDb = Math.max(0, peakDbfs - rmsDbfs);

  return {
    rmsDbfs,
    peakDbfs,
    crestFactorDb,
    clippedSamples,
    clippingEvents,
    sampleCount,
  };
}

export function computeSpectralAnalysis(
  mono: Float32Array,
  sampleRate: number,
  options?: {
    fftSize?: number;
    targetFrames?: number;
    maxFreqHz?: number;
  }
): {
  spectrogram: SpectrogramData;
  spectralSeries: SpectralFrameMetric[];
  bandEnergies: FrequencyBandDistribution;
  centroidMeanHz: number;
  flatnessMean: number;
} {
  const fftSize = options?.fftSize ?? 2048;
  const halfBins = fftSize >> 1;
  const maxFreqHz = Math.min(sampleRate / 2, options?.maxFreqHz ?? 20000);
  const nyquist = sampleRate / 2;
  const maxBin = Math.max(1, Math.min(halfBins, Math.floor((maxFreqHz / nyquist) * halfBins)));
  const durationSec = mono.length / Math.max(1, sampleRate);

  const targetFrames = options?.targetFrames ?? 220;
  const usableSamples = Math.max(0, mono.length - fftSize);
  const hopSize = Math.max(256, Math.floor(usableSamples / Math.max(1, targetFrames - 1)) || fftSize);

  const frameOffsets: number[] = [];
  if (mono.length > 0) {
    if (mono.length <= fftSize) {
      frameOffsets.push(0);
    } else {
      for (let pos = 0; pos + fftSize <= mono.length; pos += hopSize) {
        frameOffsets.push(pos);
      }
      if (frameOffsets.length === 0) {
        frameOffsets.push(0);
      }
    }
  }

  const frameCount = frameOffsets.length;
  const magnitudes = new Uint8Array(frameCount * maxBin);
  const spectralSeries: SpectralFrameMetric[] = new Array(frameCount);

  const hann = createHannWindow(fftSize);
  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);

  let subBassEnergy = 0;
  let lowMidEnergy = 0;
  let highMidEnergy = 0;
  let airEnergy = 0;

  let centroidWeightedSum = 0;
  let flatnessSum = 0;
  let activeFrameCount = 0;

  // Normalization factor for Hann window coherent gain
  const normScale = 2 / (fftSize * 0.5);

  for (let f = 0; f < frameCount; f++) {
    const offset = frameOffsets[f];
    real.fill(0);
    imag.fill(0);

    let frameSq = 0;
    const copyLen = Math.min(fftSize, mono.length - offset);
    for (let i = 0; i < copyLen; i++) {
      const sample = mono[offset + i];
      frameSq += sample * sample;
      real[i] = sample * hann[i];
    }

    radix2Fft(real, imag);

    const frameRms = Math.sqrt(frameSq / Math.max(1, copyLen));
    const frameRmsDbfs = linearToDbfs(frameRms);

    let magSum = 0;
    let freqMagSum = 0;
    let logMagSum = 0;
    let arithMagSum = 0;
    let activeBins = 0;

    for (let b = 0; b < maxBin; b++) {
      const mag = Math.hypot(real[b], imag[b]) * normScale;
      const db = linearToDbfs(mag);
      // Map -90 dBFS..0 dBFS into 0..255
      const normalized = Math.max(0, Math.min(255, Math.round(((db + 90) / 90) * 255)));
      magnitudes[f * maxBin + b] = normalized;

      const freq = (b * sampleRate) / fftSize;
      if (b > 0) {
        magSum += mag;
        freqMagSum += freq * mag;
        logMagSum += Math.log(mag + EPSILON);
        arithMagSum += mag + EPSILON;
        activeBins++;

        const power = mag * mag;
        if (freq >= 20 && freq < 250) {
          subBassEnergy += power;
        } else if (freq >= 250 && freq < 2000) {
          lowMidEnergy += power;
        } else if (freq >= 2000 && freq < 6000) {
          highMidEnergy += power;
        } else if (freq >= 6000 && freq <= 20000) {
          airEnergy += power;
        }
      }
    }

    const centroidHz = magSum > 1e-9 ? freqMagSum / magSum : 0;
    const geoMean = activeBins > 0 ? Math.exp(logMagSum / activeBins) : 0;
    const arithMean = activeBins > 0 ? arithMagSum / activeBins : 1;
    const flatness = magSum > 1e-9 ? Math.max(0, Math.min(1, geoMean / arithMean)) : 0;

    if (magSum > 1e-7) {
      centroidWeightedSum += centroidHz;
      flatnessSum += flatness;
      activeFrameCount++;
    }

    const timeSec = (offset + copyLen / 2) / Math.max(1, sampleRate);
    spectralSeries[f] = {
      timeSec: Math.min(durationSec, timeSec),
      centroidHz,
      flatness,
      rmsDbfs: frameRmsDbfs,
    };
  }

  const totalBandEnergy = subBassEnergy + lowMidEnergy + highMidEnergy + airEnergy;
  const bandEnergies: FrequencyBandDistribution =
    totalBandEnergy > EPSILON
      ? {
          subBassPct: (subBassEnergy / totalBandEnergy) * 100,
          lowMidPct: (lowMidEnergy / totalBandEnergy) * 100,
          highMidPct: (highMidEnergy / totalBandEnergy) * 100,
          airBrilliancePct: (airEnergy / totalBandEnergy) * 100,
        }
      : {
          subBassPct: 0,
          lowMidPct: 0,
          highMidPct: 0,
          airBrilliancePct: 0,
        };

  return {
    spectrogram: {
      frameCount,
      binCount: maxBin,
      maxFreqHz,
      durationSec,
      magnitudes,
    },
    spectralSeries,
    bandEnergies,
    centroidMeanHz: activeFrameCount > 0 ? centroidWeightedSum / activeFrameCount : 0,
    flatnessMean: activeFrameCount > 0 ? flatnessSum / activeFrameCount : 0,
  };
}

export function buildAcousticSummary(
  channels: Float32Array[],
  mono: Float32Array,
  sampleRate: number
): {
  summary: AcousticSummary;
  spectrogram: SpectrogramData;
  spectralSeries: SpectralFrameMetric[];
} {
  const amp = computeAmplitudeAndClipping(channels);
  const spectral = computeSpectralAnalysis(mono, sampleRate);
  const totalSamples = mono.length;
  const durationSec = totalSamples / Math.max(1, sampleRate);

  return {
    summary: {
      durationSec,
      sampleRate,
      numberOfChannels: channels.length,
      totalSamples,
      rmsDbfs: amp.rmsDbfs,
      peakDbfs: amp.peakDbfs,
      crestFactorDb: amp.crestFactorDb,
      clippedSamples: amp.clippedSamples,
      clippingEvents: amp.clippingEvents,
      centroidMeanHz: spectral.centroidMeanHz,
      flatnessMean: spectral.flatnessMean,
      bandEnergies: spectral.bandEnergies,
    },
    spectrogram: spectral.spectrogram,
    spectralSeries: spectral.spectralSeries,
  };
}

export function measureAudioRegion(
  channels: Float32Array[],
  mono: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number
): RegionMeasurement {
  const durationSec = mono.length / Math.max(1, sampleRate);
  const clampedStart = Math.max(0, Math.min(durationSec, Math.min(startSec, endSec)));
  const clampedEnd = Math.max(clampedStart, Math.min(durationSec, Math.max(startSec, endSec)));

  const startIdx = Math.floor(clampedStart * sampleRate);
  const endIdx = Math.min(mono.length, Math.max(startIdx + 1, Math.floor(clampedEnd * sampleRate)));

  const amp = computeAmplitudeAndClipping(channels, startIdx, endIdx);
  const slice = mono.subarray(startIdx, endIdx);
  const spectral = computeSpectralAnalysis(slice, sampleRate, {
    fftSize: 2048,
    targetFrames: 48,
  });

  return {
    startSec: clampedStart,
    endSec: clampedEnd,
    sampleCount: amp.sampleCount,
    rmsDbfs: amp.rmsDbfs,
    peakDbfs: amp.peakDbfs,
    clippedSamples: amp.clippedSamples,
    centroidMeanHz: spectral.centroidMeanHz,
    flatnessMean: spectral.flatnessMean,
    bandEnergies: spectral.bandEnergies,
  };
}

export function computeFeatureComparison(
  primary: AcousticSummary,
  reference: AcousticSummary
): FeatureComparisonResult {
  const vecA = [
    primary.bandEnergies.subBassPct,
    primary.bandEnergies.lowMidPct,
    primary.bandEnergies.highMidPct,
    primary.bandEnergies.airBrilliancePct,
  ];
  const vecB = [
    reference.bandEnergies.subBassPct,
    reference.bandEnergies.lowMidPct,
    reference.bandEnergies.highMidPct,
    reference.bandEnergies.airBrilliancePct,
  ];

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  const cosine = denom > EPSILON ? Math.max(0, Math.min(1, dot / denom)) : 0;

  return {
    bandEnergyCosineSimilarity: cosine,
    centroidDeltaHz: reference.centroidMeanHz - primary.centroidMeanHz,
    flatnessDelta: reference.flatnessMean - primary.flatnessMean,
    rmsDeltaDb: reference.rmsDbfs - primary.rmsDbfs,
    durationDeltaSec: reference.durationSec - primary.durationSec,
  };
}

export function formatTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.00';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(2).padStart(5, '0')}`;
}
