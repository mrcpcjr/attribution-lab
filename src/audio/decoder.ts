import type { LoadedAudioTrack, ReferenceTrack } from '../types/analysis';
import { buildAcousticSummary, computeWaveformPeaks, mixChannelsToMono } from './dsp';
import { parseAudioContainerMetadata } from './metadataParser';

export const MAX_AUDIO_FILE_BYTES = 100 * 1024 * 1024; // 100 MB client-side decode ceiling

export const ACCEPTED_AUDIO_EXTENSIONS = ['.wav', '.mp3', '.flac', '.ogg', '.m4a', '.aac', '.webm', '.opus'];

export interface DecodedTrackResult {
  track: LoadedAudioTrack;
  audioBuffer: AudioBuffer;
}

export interface DecodedReferenceResult {
  reference: ReferenceTrack;
  audioBuffer: AudioBuffer;
}

function validateAudioFile(file: File): void {
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes) and cannot be decoded.`);
  }
  if (file.size > MAX_AUDIO_FILE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `"${file.name}" is ${sizeMb} MB, exceeding the 100 MB local browser analysis limit.`
    );
  }
}

async function decodeWithWebAudio(
  audioCtx: AudioContext,
  arrayBuffer: ArrayBuffer,
  fileName: string
): Promise<AudioBuffer> {
  try {
    // Copy buffer so decodeAudioData detaching does not affect metadata inspection
    const copy = arrayBuffer.slice(0);
    return await audioCtx.decodeAudioData(copy);
  } catch {
    throw new Error(
      `Browser could not decode "${fileName}". Verify the file is not corrupted and uses a browser-supported codec (WAV, MP3, AAC/M4A, OGG/Opus, or FLAC).`
    );
  }
}

export interface AudioSourceMetadataOptions {
  isSynthesizedSample?: boolean;
  sourceUrl?: string;
  sourcePlatform?: string;
  sourceTitle?: string;
  sourceUploader?: string;
}

export async function decodePrimaryAudioFile(
  file: File,
  audioCtx: AudioContext,
  options?: AudioSourceMetadataOptions
): Promise<DecodedTrackResult> {
  validateAudioFile(file);
  const arrayBuffer = await file.arrayBuffer();
  const containerMetadata = parseAudioContainerMetadata(
    arrayBuffer,
    file.type,
    file.name
  );
  const audioBuffer = await decodeWithWebAudio(audioCtx, arrayBuffer, file.name);

  if (audioBuffer.length === 0 || audioBuffer.duration <= 0) {
    throw new Error(`"${file.name}" decoded to zero audio samples.`);
  }

  const channelData: Float32Array[] = [];
  for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
    channelData.push(new Float32Array(audioBuffer.getChannelData(c)));
  }

  const monoData = mixChannelsToMono(channelData);
  const waveformPeaks = computeWaveformPeaks(monoData, 560);
  const { summary, spectrogram, spectralSeries } = buildAcousticSummary(
    channelData,
    monoData,
    audioBuffer.sampleRate
  );

  const track: LoadedAudioTrack = {
    id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
    fileName: file.name,
    fileSizeBytes: file.size,
    mimeType: file.type || 'audio/unknown',
    lastModified: file.lastModified,
    isSynthesizedSample: Boolean(options?.isSynthesizedSample),
    sourceUrl: options?.sourceUrl,
    sourcePlatform: options?.sourcePlatform,
    sourceTitle: options?.sourceTitle,
    sourceUploader: options?.sourceUploader,
    channelData,
    monoData,
    waveformPeaks,
    summary,
    spectrogram,
    spectralSeries,
    containerMetadata,
  };

  return { track, audioBuffer };
}

export async function decodeReferenceAudioFile(
  file: File,
  audioCtx: AudioContext,
  options?: AudioSourceMetadataOptions
): Promise<DecodedReferenceResult> {
  validateAudioFile(file);
  const arrayBuffer = await file.arrayBuffer();
  const audioBuffer = await decodeWithWebAudio(audioCtx, arrayBuffer, file.name);

  if (audioBuffer.length === 0 || audioBuffer.duration <= 0) {
    throw new Error(`Reference "${file.name}" decoded to zero audio samples.`);
  }

  const channelData: Float32Array[] = [];
  for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
    channelData.push(new Float32Array(audioBuffer.getChannelData(c)));
  }

  const monoData = mixChannelsToMono(channelData);
  const waveformPeaks = computeWaveformPeaks(monoData, 240);
  const { summary } = buildAcousticSummary(channelData, monoData, audioBuffer.sampleRate);

  const reference: ReferenceTrack = {
    id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    fileName: file.name,
    fileSizeBytes: file.size,
    mimeType: file.type || 'audio/unknown',
    isSynthesizedSample: Boolean(options?.isSynthesizedSample),
    sourceUrl: options?.sourceUrl,
    sourcePlatform: options?.sourcePlatform,
    sourceTitle: options?.sourceTitle,
    sourceUploader: options?.sourceUploader,
    summary,
    waveformPeaks,
  };

  return { reference, audioBuffer };
}

function safeDecodeHeader(value: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const decoded = decodeURIComponent(value).trim();
    return decoded || undefined;
  } catch {
    return value.trim() || undefined;
  }
}

export class RemoteAudioFetchError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'RemoteAudioFetchError';
    this.code = code;
  }
}

export async function fetchRemoteAudioFile(
  rawUrl: string,
  options?: { cookiesTxt?: string }
): Promise<{
  file: File;
  resolvedUrl: string;
  sourcePlatform?: string;
  sourceTitle?: string;
  sourceUploader?: string;
}> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new RemoteAudioFetchError('Enter an http:// or https:// audio link to scan.');
  }

  let res: Response;
  try {
    res = await fetch('/api/audio/fetch-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: trimmed,
        ...(options?.cookiesTxt?.trim() ? { cookiesTxt: options.cookiesTxt } : {}),
      }),
    });
  } catch {
    throw new RemoteAudioFetchError('Could not reach the local server proxy to fetch that URL.');
  }

  if (!res.ok) {
    let errorMsg = `Failed to fetch audio URL (HTTP ${res.status}).`;
    let errorCode: string | undefined;
    try {
      const payload = (await res.json()) as { error?: string; code?: string };
      if (payload?.error) errorMsg = payload.error;
      if (payload?.code) errorCode = payload.code;
    } catch {
      // keep default message
    }
    throw new RemoteAudioFetchError(errorMsg, errorCode);
  }

  const blob = await res.blob();
  const contentType =
    res.headers.get('x-audio-content-type') || blob.type || 'audio/unknown';

  const fileName =
    safeDecodeHeader(res.headers.get('x-audio-filename')) || 'remote-audio-file';
  const resolvedUrl =
    safeDecodeHeader(res.headers.get('x-resolved-url')) || trimmed;
  const sourcePlatform = safeDecodeHeader(res.headers.get('x-audio-extractor'));
  const sourceTitle = safeDecodeHeader(res.headers.get('x-audio-title'));
  const sourceUploader = safeDecodeHeader(res.headers.get('x-audio-uploader'));

  const file = new File([blob], fileName, {
    type: contentType,
    lastModified: Date.now(),
  });

  return {
    file,
    resolvedUrl,
    sourcePlatform,
    sourceTitle,
    sourceUploader,
  };
}
