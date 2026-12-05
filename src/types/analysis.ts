export type AnalysisMode = 'detection' | 'provenance' | 'similarity' | 'review';

export interface WaveformBucket {
  min: number;
  max: number;
}

export interface FrequencyBandDistribution {
  subBassPct: number; // 20 - 250 Hz
  lowMidPct: number; // 250 - 2000 Hz
  highMidPct: number; // 2000 - 6000 Hz
  airBrilliancePct: number; // 6000 - 20000 Hz
}

export interface SpectralFrameMetric {
  timeSec: number;
  centroidHz: number;
  flatness: number;
  rmsDbfs: number;
}

export interface SpectrogramData {
  frameCount: number;
  binCount: number;
  maxFreqHz: number;
  durationSec: number;
  /** Row-major magnitudes mapped 0..255: frame * binCount + bin (bin 0 = lowest freq) */
  magnitudes: Uint8Array;
}

export interface AcousticSummary {
  durationSec: number;
  sampleRate: number;
  numberOfChannels: number;
  totalSamples: number;
  rmsDbfs: number;
  peakDbfs: number;
  crestFactorDb: number;
  clippedSamples: number;
  clippingEvents: number;
  centroidMeanHz: number;
  flatnessMean: number;
  bandEnergies: FrequencyBandDistribution;
}

export interface RegionMeasurement {
  startSec: number;
  endSec: number;
  sampleCount: number;
  rmsDbfs: number;
  peakDbfs: number;
  clippedSamples: number;
  centroidMeanHz: number;
  flatnessMean: number;
  bandEnergies: FrequencyBandDistribution;
}

export interface ParsedContainerMetadata {
  containerType: string;
  tags: Record<string, string>;
  c2paMarkerFound: boolean;
  softwareTag: string | null;
  parserNotes: string[];
}

export interface LoadedAudioTrack {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  lastModified: number;
  isSynthesizedSample: boolean;
  sourceUrl?: string;
  sourcePlatform?: string;
  sourceTitle?: string;
  sourceUploader?: string;
  channelData: Float32Array[];
  monoData: Float32Array;
  waveformPeaks: WaveformBucket[];
  summary: AcousticSummary;
  spectrogram: SpectrogramData;
  spectralSeries: SpectralFrameMetric[];
  containerMetadata: ParsedContainerMetadata;
}

export interface DetectorStatus {
  connected: boolean;
  provider: string | null;
  modelVersion: string | null;
  destinationHost: string | null;
  supportedFormats: string[];
  limitations: string[];
  scoreType: 'calibrated_probability' | 'uncalibrated_score' | null;
}

export interface DetectorSegmentFinding {
  startSec: number;
  endSec: number;
  label: string;
  score: number | null;
  note: string;
}

export interface DetectorResult {
  isDemo: boolean;
  provider: string;
  modelVersion: string;
  destinationHost: string;
  supportedFormats: string[];
  limitations: string[];
  scoreType: 'calibrated_probability' | 'uncalibrated_score';
  analyzedAt: string;
  summaryLabel: string;
  rawOutput: unknown;
  segments?: DetectorSegmentFinding[];
}

export type ClaimedOrigin = 'unknown' | 'human' | 'ai_assisted' | 'ai_generated';

export interface UserProvenanceInput {
  claimedOrigin: ClaimedOrigin;
  creatorOrSubmitter: string;
  productionTools: string;
  generationModelOrPrompt: string;
  sessionNotes: string;
}

export type AnnotationCategory =
  | 'listening_note'
  | 'artifact_observation'
  | 'performance_arrangement'
  | 'provenance_question';

export interface UserAnnotation {
  id: string;
  startSec: number;
  endSec: number;
  category: AnnotationCategory;
  note: string;
  createdAt: string;
}

export interface ReferenceTrack {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  isSynthesizedSample: boolean;
  sourceUrl?: string;
  sourcePlatform?: string;
  sourceTitle?: string;
  sourceUploader?: string;
  summary: AcousticSummary;
  waveformPeaks: WaveformBucket[];
}

export interface FeatureComparisonResult {
  bandEnergyCosineSimilarity: number; // 0..1
  centroidDeltaHz: number;
  flatnessDelta: number;
  rmsDeltaDb: number;
  durationDeltaSec: number;
}

export type NeutralConclusion =
  | 'Evidence is inconclusive.'
  | 'The connected detector flagged this audio; independent verification is needed.'
  | 'Provenance information was supplied by the user and has not been independently verified.'
  | 'Acoustic and reference comparisons were reviewed; authorship remains unverified.';
