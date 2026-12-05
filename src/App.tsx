import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileAudio, KeyRound, Link2, Loader2, MonitorSpeaker, RotateCcw, Upload } from 'lucide-react';
import type {
  AnalysisMode,
  AnnotationCategory,
  DetectorResult,
  DetectorStatus,
  LoadedAudioTrack,
  ReferenceTrack,
  UserAnnotation,
  UserProvenanceInput,
} from './types/analysis';
import {
  ACCEPTED_AUDIO_EXTENSIONS,
  decodePrimaryAudioFile,
  decodeReferenceAudioFile,
  fetchRemoteAudioFile,
  RemoteAudioFetchError,
} from './audio/decoder';
import { measureAudioRegion } from './audio/dsp';
import {
  createCalibrationSampleWavFile,
  createReferenceSampleWavFiles,
} from './audio/sampleGenerator';
import { buildDemoDetectorResult } from './audio/demoDetector';
import { HeaderBar } from './components/HeaderBar';
import { UploadWorkspace } from './components/UploadWorkspace';
import { WaveformSpectrogramStage } from './components/WaveformSpectrogramStage';
import { SpectralTrendsChart } from './components/SpectralTrendsChart';
import { AcousticSummaryStrip } from './components/AcousticSummaryStrip';
import { EvidenceTimelinePanel } from './components/EvidenceTimelinePanel';
import { DetectionModePanel } from './components/modes/DetectionModePanel';
import { ProvenanceModePanel } from './components/modes/ProvenanceModePanel';
import { SimilarityModePanel } from './components/modes/SimilarityModePanel';
import { HumanReviewModePanel } from './components/modes/HumanReviewModePanel';
import { ExportReportModal } from './components/ExportReportModal';
import { AudioCaptureModal } from './components/AudioCaptureModal';

const INITIAL_PROVENANCE: UserProvenanceInput = {
  claimedOrigin: 'unknown',
  creatorOrSubmitter: '',
  productionTools: '',
  generationModelOrPrompt: '',
  sessionNotes: '',
};

const INITIAL_DETECTOR_STATUS: DetectorStatus = {
  connected: false,
  provider: null,
  modelVersion: null,
  destinationHost: null,
  supportedFormats: [],
  limitations: [],
  scoreType: null,
};

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export default function App() {
  const [track, setTrack] = useState<LoadedAudioTrack | null>(null);
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [loopRegion, setLoopRegion] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [activePlaybackId, setActivePlaybackId] = useState<string | null>(null);

  // Region & timeline state
  const [selectedRegion, setSelectedRegion] = useState<{
    startSec: number;
    endSec: number;
  } | null>(null);

  // Separate analysis mode state
  const [activeMode, setActiveMode] = useState<AnalysisMode>('detection');

  // Detector integration & Demo Mode
  const [detectorStatus, setDetectorStatus] =
    useState<DetectorStatus>(INITIAL_DETECTOR_STATUS);
  const [realDetectorResult, setRealDetectorResult] =
    useState<DetectorResult | null>(null);
  const [isAnalyzingDetector, setIsAnalyzingDetector] = useState(false);
  const [detectorError, setDetectorError] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);

  // Provenance
  const [provenance, setProvenance] =
    useState<UserProvenanceInput>(INITIAL_PROVENANCE);

  // Reference similarity
  const [references, setReferences] = useState<ReferenceTrack[]>([]);
  const [isDecodingRef, setIsDecodingRef] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);

  // Human review annotations
  const [annotations, setAnnotations] = useState<UserAnnotation[]>([]);

  // Export & capture modals
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [showReplaceUrlBar, setShowReplaceUrlBar] = useState(false);
  const [replaceUrlInput, setReplaceUrlInput] = useState('');
  const [audioErrorCode, setAudioErrorCode] = useState<string | null>(null);
  const [sessionCookies, setSessionCookies] = useState('');
  const [showReplaceCookies, setShowReplaceCookies] = useState(false);
  const [isCaptureOpen, setIsCaptureOpen] = useState(false);
  const [captureTargetMode, setCaptureTargetMode] = useState<'primary' | 'reference'>('primary');
  const [capturePrefillUrl, setCapturePrefillUrl] = useState('');

  // Web Audio refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const primaryBufferRef = useRef<AudioBuffer | null>(null);
  const refBuffersRef = useRef<Map<string, AudioBuffer>>(new Map());
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const playbackStartCtxTimeRef = useRef<number>(0);
  const playbackOffsetRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);

  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const getAudioContext = useCallback(() => {
    if (!audioCtxRef.current) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      audioCtxRef.current = new Ctx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  // Poll server-side detector availability once on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/detector/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DetectorStatus | null) => {
        if (!cancelled && data) {
          setDetectorStatus(data);
        }
      })
      .catch(() => {
        // Leave default unconnected state
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const stopPlayback = useCallback((resetOffset = false) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.onended = null;
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore already stopped
      }
      sourceNodeRef.current = null;
    }
    setIsPlaying(false);
    setActivePlaybackId(null);
    if (resetOffset) {
      playbackOffsetRef.current = 0;
      setCurrentTimeSec(0);
    }
  }, []);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      stopPlayback(true);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, [stopPlayback]);

  // Update gain smoothly
  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setValueAtTime(
        isMuted ? 0 : volume,
        audioCtxRef.current.currentTime
      );
    }
  }, [volume, isMuted]);

  const startBufferPlayback = useCallback(
    (
      buffer: AudioBuffer,
      playbackId: string,
      offsetSec: number,
      shouldLoop: boolean,
      loopBounds?: { startSec: number; endSec: number } | null
    ) => {
      const ctx = getAudioContext();
      stopPlayback(false);

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      if (shouldLoop) {
        source.loop = true;
        if (loopBounds && loopBounds.endSec - loopBounds.startSec > 0.05) {
          source.loopStart = loopBounds.startSec;
          source.loopEnd = loopBounds.endSec;
        } else {
          source.loopStart = 0;
          source.loopEnd = buffer.duration;
        }
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(isMuted ? 0 : volume, ctx.currentTime);
      source.connect(gain);
      gain.connect(ctx.destination);

      const safeOffset = Math.max(0, Math.min(buffer.duration - 0.01, offsetSec));
      playbackStartCtxTimeRef.current = ctx.currentTime;
      playbackOffsetRef.current = safeOffset;
      sourceNodeRef.current = source;
      gainNodeRef.current = gain;

      source.onended = () => {
        if (sourceNodeRef.current === source) {
          stopPlayback(false);
          if (playbackId === 'primary') {
            setCurrentTimeSec(0);
            playbackOffsetRef.current = 0;
          }
        }
      };

      source.start(0, safeOffset);
      setIsPlaying(playbackId === 'primary');
      setActivePlaybackId(playbackId);

      if (playbackId === 'primary') {
        const tick = () => {
          if (!audioCtxRef.current || sourceNodeRef.current !== source) return;
          const elapsed = audioCtxRef.current.currentTime - playbackStartCtxTimeRef.current;
          let pos = playbackOffsetRef.current + elapsed;
          if (shouldLoop) {
            const lStart =
              loopBounds && loopBounds.endSec - loopBounds.startSec > 0.05
                ? loopBounds.startSec
                : 0;
            const lEnd =
              loopBounds && loopBounds.endSec - loopBounds.startSec > 0.05
                ? loopBounds.endSec
                : buffer.duration;
            const span = Math.max(0.05, lEnd - lStart);
            if (pos >= lEnd) {
              pos = lStart + ((pos - lStart) % span);
            }
          } else if (pos >= buffer.duration) {
            pos = buffer.duration;
          }
          setCurrentTimeSec(pos);
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }
    },
    [getAudioContext, isMuted, stopPlayback, volume]
  );

  const handleTogglePrimaryPlay = useCallback(() => {
    const buffer = primaryBufferRef.current;
    if (!buffer) return;
    if (isPlaying && activePlaybackId === 'primary') {
      // Pause at current position
      if (audioCtxRef.current) {
        const elapsed =
          audioCtxRef.current.currentTime - playbackStartCtxTimeRef.current;
        const pausedPos = Math.min(buffer.duration, playbackOffsetRef.current + elapsed);
        stopPlayback(false);
        playbackOffsetRef.current = pausedPos;
        setCurrentTimeSec(pausedPos);
      } else {
        stopPlayback(false);
      }
      return;
    }

    const startAt =
      selectedRegion &&
      (currentTimeSec < selectedRegion.startSec || currentTimeSec >= selectedRegion.endSec)
        ? selectedRegion.startSec
        : currentTimeSec >= buffer.duration
          ? 0
          : currentTimeSec;
    startBufferPlayback(buffer, 'primary', startAt, loopRegion, selectedRegion);
  }, [
    activePlaybackId,
    currentTimeSec,
    isPlaying,
    loopRegion,
    selectedRegion,
    startBufferPlayback,
    stopPlayback,
  ]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const buffer = primaryBufferRef.current;
      if (!buffer) return;
      const clamped = Math.max(0, Math.min(buffer.duration, timeSec));
      playbackOffsetRef.current = clamped;
      setCurrentTimeSec(clamped);
      if (isPlaying && activePlaybackId === 'primary') {
        startBufferPlayback(buffer, 'primary', clamped, loopRegion, selectedRegion);
      }
    },
    [activePlaybackId, isPlaying, loopRegion, selectedRegion, startBufferPlayback]
  );

  const handleLoadPrimaryFile = useCallback(
    async (
      file: File,
      isSample = false,
      sourceMeta?: {
        sourceUrl?: string;
        sourcePlatform?: string;
        sourceTitle?: string;
        sourceUploader?: string;
      }
    ) => {
      stopPlayback(true);
      setIsLoadingAudio(true);
      setAudioError(null);
      setAudioErrorCode(null);
      try {
        const ctx = getAudioContext();
        const decoded = await decodePrimaryAudioFile(file, ctx, {
          isSynthesizedSample: isSample,
          sourceUrl: sourceMeta?.sourceUrl,
          sourcePlatform: sourceMeta?.sourcePlatform,
          sourceTitle: sourceMeta?.sourceTitle,
          sourceUploader: sourceMeta?.sourceUploader,
        });
        primaryBufferRef.current = decoded.audioBuffer;
        setTrack(decoded.track);
        setRawFile(file);
        setSelectedRegion(null);
        setRealDetectorResult(null);
        setDetectorError(null);
        setAnnotations([]);
        setProvenance(INITIAL_PROVENANCE);
        setShowReplaceUrlBar(false);
        setReplaceUrlInput('');
        setShowReplaceCookies(false);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to decode audio file.';
        setAudioError(message);
      } finally {
        setIsLoadingAudio(false);
      }
    },
    [getAudioContext, stopPlayback]
  );

  const handleLoadPrimaryUrl = useCallback(
    async (rawUrl: string, cookiesOverride?: string) => {
      stopPlayback(true);
      setIsLoadingAudio(true);
      setAudioError(null);
      setAudioErrorCode(null);
      try {
        const effectiveCookies =
          cookiesOverride !== undefined ? cookiesOverride : sessionCookies;
        const {
          file,
          resolvedUrl,
          sourcePlatform,
          sourceTitle,
          sourceUploader,
        } = await fetchRemoteAudioFile(rawUrl, { cookiesTxt: effectiveCookies });
        await handleLoadPrimaryFile(file, false, {
          sourceUrl: resolvedUrl,
          sourcePlatform,
          sourceTitle,
          sourceUploader,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to fetch or decode audio link.';
        setAudioError(message);
        if (err instanceof RemoteAudioFetchError && err.code) {
          setAudioErrorCode(err.code);
          if (err.code === 'YOUTUBE_BOT_CHECK') {
            setShowReplaceCookies(true);
          }
        }
        setIsLoadingAudio(false);
      }
    },
    [handleLoadPrimaryFile, sessionCookies, stopPlayback]
  );

  const handleLoadSampleAudio = useCallback(() => {
    const sampleFile = createCalibrationSampleWavFile();
    void handleLoadPrimaryFile(sampleFile, true);
  }, [handleLoadPrimaryFile]);

  const handleResetWorkspace = useCallback(() => {
    stopPlayback(true);
    primaryBufferRef.current = null;
    refBuffersRef.current.clear();
    setTrack(null);
    setRawFile(null);
    setAudioError(null);
    setAudioErrorCode(null);
    setSessionCookies('');
    setShowReplaceCookies(false);
    setSelectedRegion(null);
    setRealDetectorResult(null);
    setDetectorError(null);
    setIsDemoMode(false);
    setProvenance(INITIAL_PROVENANCE);
    setReferences([]);
    setRefError(null);
    setAnnotations([]);
    setActiveMode('detection');
    setIsExportOpen(false);
  }, [stopPlayback]);

  const handleUploadReferences = useCallback(
    async (files: FileList) => {
      setIsDecodingRef(true);
      setRefError(null);
      try {
        const ctx = getAudioContext();
        const added: ReferenceTrack[] = [];
        for (const file of Array.from(files)) {
          const decoded = await decodeReferenceAudioFile(file, ctx);
          refBuffersRef.current.set(decoded.reference.id, decoded.audioBuffer);
          added.push(decoded.reference);
        }
        setReferences((prev) => [...prev, ...added]);
      } catch (err) {
        setRefError(
          err instanceof Error ? err.message : 'Failed to decode reference file.'
        );
      } finally {
        setIsDecodingRef(false);
      }
    },
    [getAudioContext]
  );

  const handleAddReferenceUrl = useCallback(
    async (rawUrl: string) => {
      setIsDecodingRef(true);
      setRefError(null);
      try {
        const {
          file,
          resolvedUrl,
          sourcePlatform,
          sourceTitle,
          sourceUploader,
        } = await fetchRemoteAudioFile(rawUrl, { cookiesTxt: sessionCookies });
        const ctx = getAudioContext();
        const decoded = await decodeReferenceAudioFile(file, ctx, {
          sourceUrl: resolvedUrl,
          sourcePlatform,
          sourceTitle,
          sourceUploader,
        });
        refBuffersRef.current.set(decoded.reference.id, decoded.audioBuffer);
        setReferences((prev) => [...prev, decoded.reference]);
      } catch (err) {
        setRefError(
          err instanceof Error ? err.message : 'Failed to fetch or decode reference URL.'
        );
      } finally {
        setIsDecodingRef(false);
      }
    },
    [getAudioContext, sessionCookies]
  );

  const handleCapturedAudioFile = useCallback(
    async (
      file: File,
      meta: { sourceUrl?: string; sourcePlatform: string; sourceTitle?: string }
    ) => {
      if (captureTargetMode === 'reference') {
        setIsDecodingRef(true);
        setRefError(null);
        try {
          const ctx = getAudioContext();
          const decoded = await decodeReferenceAudioFile(file, ctx, {
            sourceUrl: meta.sourceUrl,
            sourcePlatform: meta.sourcePlatform,
            sourceTitle: meta.sourceTitle,
          });
          refBuffersRef.current.set(decoded.reference.id, decoded.audioBuffer);
          setReferences((prev) => [...prev, decoded.reference]);
        } catch (err) {
          setRefError(
            err instanceof Error ? err.message : 'Failed to decode captured reference audio.'
          );
        } finally {
          setIsDecodingRef(false);
        }
        return;
      }

      await handleLoadPrimaryFile(file, false, {
        sourceUrl: meta.sourceUrl,
        sourcePlatform: meta.sourcePlatform,
        sourceTitle: meta.sourceTitle,
      });
    },
    [captureTargetMode, getAudioContext, handleLoadPrimaryFile]
  );

  const handleLoadSampleReferences = useCallback(async () => {
    setIsDecodingRef(true);
    setRefError(null);
    try {
      const ctx = getAudioContext();
      const files = createReferenceSampleWavFiles();
      const added: ReferenceTrack[] = [];
      for (const f of files) {
        const decoded = await decodeReferenceAudioFile(f, ctx, {
          isSynthesizedSample: true,
        });
        refBuffersRef.current.set(decoded.reference.id, decoded.audioBuffer);
        added.push(decoded.reference);
      }
      setReferences((prev) => [...prev, ...added]);
    } catch (err) {
      setRefError(
        err instanceof Error ? err.message : 'Failed to generate sample references.'
      );
    } finally {
      setIsDecodingRef(false);
    }
  }, [getAudioContext]);

  const handleTogglePlayComparison = useCallback(
    (targetId: 'primary' | string) => {
      if (activePlaybackId === targetId) {
        stopPlayback(false);
        return;
      }
      if (targetId === 'primary') {
        if (primaryBufferRef.current) {
          startBufferPlayback(primaryBufferRef.current, 'primary', 0, false, null);
        }
        return;
      }
      const refBuf = refBuffersRef.current.get(targetId);
      if (refBuf) {
        startBufferPlayback(refBuf, targetId, 0, false, null);
      }
    },
    [activePlaybackId, startBufferPlayback, stopPlayback]
  );

  const handleInitiateExternalDetector = useCallback(async () => {
    if (!rawFile || !detectorStatus.connected) return;
    setIsAnalyzingDetector(true);
    setDetectorError(null);
    try {
      const arrayBuf = await rawFile.arrayBuffer();
      const audioBase64 = arrayBufferToBase64(arrayBuf);
      const res = await fetch('/api/detector/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userInitiated: true,
          fileName: rawFile.name,
          mimeType: rawFile.type || 'application/octet-stream',
          audioBase64,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'External detector analysis failed.');
      }
      setRealDetectorResult({
        isDemo: false,
        provider: data.provider,
        modelVersion: data.modelVersion,
        destinationHost: data.destinationHost,
        supportedFormats: data.supportedFormats || [],
        limitations: data.limitations || [],
        scoreType: data.scoreType || 'uncalibrated_score',
        analyzedAt: data.analyzedAt || new Date().toISOString(),
        summaryLabel: 'Raw detector payload received (see JSON output)',
        rawOutput: data.rawOutput,
      });
    } catch (err) {
      setDetectorError(
        err instanceof Error ? err.message : 'External detector request failed.'
      );
    } finally {
      setIsAnalyzingDetector(false);
    }
  }, [detectorStatus.connected, rawFile]);

  const activeDetectorResult: DetectorResult | null = useMemo(() => {
    if (isDemoMode && track) {
      return buildDemoDetectorResult(track.summary.durationSec);
    }
    return realDetectorResult;
  }, [isDemoMode, realDetectorResult, track]);

  const selectedRegionMeasurement = useMemo(() => {
    if (!track || !selectedRegion) return null;
    return measureAudioRegion(
      track.channelData,
      track.monoData,
      track.summary.sampleRate,
      selectedRegion.startSec,
      selectedRegion.endSec
    );
  }, [track, selectedRegion]);

  const scrollToSection = useCallback((id: string) => {
    if (id === 'analysis-modes') {
      setActiveMode('similarity');
    }
    const el = document.getElementById(id) || document.getElementById('top');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  return (
    <div id="top" className="min-h-screen bg-[#07090E] text-slate-100 flex flex-col">
      <HeaderBar
        hasTrack={Boolean(track)}
        onExportClick={() => setIsExportOpen(true)}
        onNavigate={scrollToSection}
      />

      <main className="flex-1">
        {!track ? (
          <UploadWorkspace
            isLoading={isLoadingAudio}
            errorMessage={audioError}
            errorCode={audioErrorCode}
            sessionCookies={sessionCookies}
            onChangeSessionCookies={setSessionCookies}
            onSelectFile={(file) => void handleLoadPrimaryFile(file, false)}
            onScanUrl={(url, cookiesOverride) => void handleLoadPrimaryUrl(url, cookiesOverride)}
            onLoadSampleAudio={handleLoadSampleAudio}
            onOpenCaptureModal={(prefill) => {
              setCaptureTargetMode('primary');
              setCapturePrefillUrl(prefill || '');
              setIsCaptureOpen(true);
            }}
            onDismissError={() => {
              setAudioError(null);
              setAudioErrorCode(null);
            }}
          />
        ) : (
          <div className="mx-auto max-w-[1440px] space-y-6 px-6 py-6">
            {/* Workspace File & Actions Bar */}
            <div className="rounded-lg border border-slate-800 bg-[#0D111A] px-5 py-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <FileAudio className="h-5 w-5 shrink-0 text-cyan-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <h1 className="truncate text-base font-semibold text-slate-100">
                      {track.fileName}
                    </h1>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs font-mono tabular-nums text-slate-400">
                      <span>
                        {track.isSynthesizedSample
                          ? 'Calibration sample'
                          : track.sourcePlatform && track.sourcePlatform !== 'direct'
                            ? `Media link (${track.sourcePlatform})`
                            : track.sourceUrl
                              ? 'Remote URL scan'
                              : 'Local audio file'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{track.summary.sampleRate.toLocaleString()} Hz</span>
                      <span aria-hidden="true">·</span>
                      <span>{track.summary.numberOfChannels} ch</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {detectorStatus.connected
                          ? `Detector: ${detectorStatus.provider}`
                          : isDemoMode
                            ? 'Detector: Demo Mode preview'
                            : 'AI detector not connected'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={replaceInputRef}
                    type="file"
                    accept={ACCEPTED_AUDIO_EXTENSIONS.join(',')}
                    className="sr-only"
                    aria-label="Replace audio file"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handleLoadPrimaryFile(e.target.files[0], false);
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={isLoadingAudio}
                    onClick={() => replaceInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Replace Audio
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingAudio}
                    onClick={() => setShowReplaceUrlBar((s) => !s)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Scan URL
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingAudio}
                    onClick={() => {
                      setCaptureTargetMode('primary');
                      setCapturePrefillUrl(replaceUrlInput.trim());
                      setIsCaptureOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MonitorSpeaker className="h-3.5 w-3.5" aria-hidden="true" />
                    Capture Tab
                  </button>
                  <button
                    type="button"
                    onClick={handleResetWorkspace}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset Workspace
                  </button>
                </div>
              </div>

              {showReplaceUrlBar && (
                <div className="space-y-2.5 border-t border-slate-800 pt-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!replaceUrlInput.trim() || isLoadingAudio) return;
                      void handleLoadPrimaryUrl(replaceUrlInput.trim());
                    }}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <input
                      type="url"
                      value={replaceUrlInput}
                      disabled={isLoadingAudio}
                      onChange={(e) => setReplaceUrlInput(e.target.value)}
                      placeholder="https://soundcloud.com/... or https://youtube.com/watch?v=... or direct MP3/WAV"
                      aria-label="Scan replacement audio link URL"
                      className="flex-1 rounded border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={isLoadingAudio || !replaceUrlInput.trim()}
                        className="inline-flex items-center gap-1.5 rounded bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isLoadingAudio && (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        )}
                        {isLoadingAudio ? 'Scanning…' : 'Scan Audio Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowReplaceCookies((s) => !s)}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <KeyRound className="h-3 w-3" aria-hidden="true" />
                        Cookies
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowReplaceUrlBar(false)}
                        className="rounded border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>

                  {showReplaceCookies && (
                    <div className="space-y-2 rounded border border-slate-800 bg-[#090D16] p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-300">
                          Optional ephemeral YouTube cookies (`cookies.txt` or `Cookie:` string)
                        </span>
                        {sessionCookies && (
                          <button
                            type="button"
                            onClick={() => setSessionCookies('')}
                            className="text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        value={sessionCookies}
                        disabled={isLoadingAudio}
                        onChange={(e) => setSessionCookies(e.target.value)}
                        placeholder="# Netscape HTTP Cookie File ... or SID=...; HSID=..."
                        aria-label="Replacement YouTube session cookies"
                        className="w-full rounded border border-slate-700 bg-[#0D111A] px-2.5 py-1.5 font-mono text-[11px] text-slate-100 placeholder:text-slate-500"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {audioError && (
              <div
                role="alert"
                className="space-y-2 rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
              >
                <p>{audioError}</p>
                {audioErrorCode === 'YOUTUBE_BOT_CHECK' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCaptureTargetMode('primary');
                        setCapturePrefillUrl(replaceUrlInput.trim());
                        setIsCaptureOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded bg-cyan-500 px-3 py-1 font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
                    >
                      <MonitorSpeaker className="h-3.5 w-3.5" aria-hidden="true" />
                      Capture Tab Audio
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowReplaceUrlBar(true);
                        setShowReplaceCookies(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-600 bg-slate-900 px-3 py-1 font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      Attach YouTube Cookies
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Focal Stage: Waveform + Spectrogram + Spectral Trends */}
            <WaveformSpectrogramStage
              track={track}
              isPlaying={isPlaying}
              currentTimeSec={currentTimeSec}
              loopRegion={loopRegion}
              volume={volume}
              isMuted={isMuted}
              selectedRegion={selectedRegion}
              annotations={annotations}
              detectorSegments={activeDetectorResult?.segments ?? null}
              isDemoDetector={Boolean(activeDetectorResult?.isDemo)}
              onTogglePlay={handleTogglePrimaryPlay}
              onStop={() => stopPlayback(true)}
              onSeek={handleSeek}
              onToggleLoop={() => setLoopRegion((prev) => !prev)}
              onVolumeChange={(v) => {
                setVolume(v);
                if (v > 0 && isMuted) setIsMuted(false);
              }}
              onToggleMute={() => setIsMuted((m) => !m)}
              onSelectRegion={setSelectedRegion}
              onQuickAnnotateRegion={() => {
                setActiveMode('review');
                document
                  .getElementById('analysis-modes')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            />

            <SpectralTrendsChart
              series={track.spectralSeries}
              durationSec={track.summary.durationSec}
              currentTimeSec={currentTimeSec}
              selectedRegion={selectedRegion}
              onSeek={handleSeek}
            />

            <AcousticSummaryStrip track={track} />

            {/* Synchronized Evidence Timeline */}
            <EvidenceTimelinePanel
              track={track}
              selectedRegion={selectedRegion}
              detectorResult={activeDetectorResult}
              annotations={annotations}
              onSelectRegion={setSelectedRegion}
              onSeek={handleSeek}
              onOpenReviewForRegion={() => {
                setActiveMode('review');
                document
                  .getElementById('analysis-modes')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            />

            {/* Strictly Separated Analysis Modes (No Composite Attribution Score) */}
            <section
              id="analysis-modes"
              aria-label="Separated analysis modes"
              className="rounded-lg border border-slate-800 bg-[#0D111A] p-5"
            >
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div
                  role="tablist"
                  aria-label="Analysis modes"
                  className="flex flex-wrap gap-1.5 rounded-md bg-[#07090E] p-1 border border-slate-800"
                >
                  {(
                    [
                      { id: 'detection', label: 'A. AI-Generation Detection' },
                      { id: 'provenance', label: 'B. Provenance' },
                      { id: 'similarity', label: 'C. Reference Similarity' },
                      { id: 'review', label: 'D. Human Review' },
                    ] as { id: AnalysisMode; label: string }[]
                  ).map((tab) => {
                    const active = activeMode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        role="tab"
                        aria-selected={active}
                        type="button"
                        onClick={() => setActiveMode(tab.id)}
                        className={`rounded px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-slate-800 text-cyan-200'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <span className="text-xs text-slate-400">
                  Analysis modes are kept independent and never combined into a single attribution score.
                </span>
              </div>

              {activeMode === 'detection' && (
                <DetectionModePanel
                  track={track}
                  detectorStatus={detectorStatus}
                  detectorResult={activeDetectorResult}
                  isAnalyzingDetector={isAnalyzingDetector}
                  detectorError={detectorError}
                  isDemoMode={isDemoMode}
                  onToggleDemoMode={() => setIsDemoMode((d) => !d)}
                  onInitiateExternalAnalysis={() => void handleInitiateExternalDetector()}
                  onJumpToSegment={(s, e) => {
                    setSelectedRegion({ startSec: s, endSec: e });
                    handleSeek(s);
                  }}
                />
              )}

              {activeMode === 'provenance' && (
                <ProvenanceModePanel
                  track={track}
                  provenance={provenance}
                  onChangeProvenance={setProvenance}
                />
              )}

              {activeMode === 'similarity' && (
                <SimilarityModePanel
                  primaryTrack={track}
                  references={references}
                  activePlaybackId={activePlaybackId}
                  isDecodingRef={isDecodingRef}
                  refError={refError}
                  onUploadReferences={(files) => void handleUploadReferences(files)}
                  onAddReferenceUrl={(url) => void handleAddReferenceUrl(url)}
                  onOpenCaptureReference={() => {
                    setCaptureTargetMode('reference');
                    setCapturePrefillUrl('');
                    setIsCaptureOpen(true);
                  }}
                  onLoadSampleReferences={() => void handleLoadSampleReferences()}
                  onTogglePlayTrack={handleTogglePlayComparison}
                  onRemoveReference={(id) => {
                    if (activePlaybackId === id) stopPlayback(false);
                    refBuffersRef.current.delete(id);
                    setReferences((prev) => prev.filter((r) => r.id !== id));
                  }}
                  onDismissRefError={() => setRefError(null)}
                />
              )}

              {activeMode === 'review' && (
                <HumanReviewModePanel
                  durationSec={track.summary.durationSec}
                  selectedRegion={selectedRegion}
                  currentTimeSec={currentTimeSec}
                  annotations={annotations}
                  onAddAnnotation={(ann) => {
                    setAnnotations((prev) => [
                      ...prev,
                      {
                        ...ann,
                        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        createdAt: new Date().toISOString(),
                      },
                    ]);
                  }}
                  onUpdateAnnotation={(id, note, category: AnnotationCategory) => {
                    setAnnotations((prev) =>
                      prev.map((a) => (a.id === id ? { ...a, note, category } : a))
                    );
                  }}
                  onDeleteAnnotation={(id) => {
                    setAnnotations((prev) => prev.filter((a) => a.id !== id));
                  }}
                  onJumpToAnnotation={(s, e) => {
                    setSelectedRegion({ startSec: s, endSec: e });
                    handleSeek(s);
                  }}
                />
              )}
            </section>
          </div>
        )}

        {/* Methodology & Epistemic Boundaries Footer Section */}
        <section
          id="methodology-limitations"
          aria-label="Methodology and epistemic limitations"
          className="mx-auto max-w-[1440px] px-6 pb-12 pt-4"
        >
          <div className="rounded-lg border border-slate-800/80 bg-[#0A0D14] p-6">
            <h2 className="text-sm font-semibold text-slate-200">
              Methodology &amp; Epistemic Boundaries
            </h2>
            <div className="mt-3 grid gap-6 md:grid-cols-3 text-xs leading-relaxed text-slate-400">
              <div>
                <h3 className="font-medium text-slate-300">Acoustic Signal Limits</h3>
                <p className="mt-1">
                  Waveform peaks, STFT spectrograms, RMS levels, clipping counts, spectral centroid, and spectral flatness
                  measure physical signal properties. Mastering, limiting, reverb, and lossy codecs alter these measurements
                  regardless of whether audio was recorded by humans or synthesized.
                </p>
              </div>
              <div>
                <h3 className="font-medium text-slate-300">Detector &amp; Metadata Limits</h3>
                <p className="mt-1">
                  Statistical detectors can yield false positives or negatives, especially on hybrid workflows.
                  Container tags (ID3v2, RIFF INFO) are trivially editable. Without verified cryptographic provenance
                  or external corroboration, authorship remains uncertain.
                </p>
              </div>
              <div>
                <h3 className="font-medium text-slate-300">Reference Comparison Scope</h3>
                <p className="mt-1">
                  Comparing spectral energy distributions between files highlights broad timbral balance differences or
                  similarities. It never proves copying, training-dataset membership, generator identity, or copyright infringement.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {track && (
        <ExportReportModal
          isOpen={isExportOpen}
          track={track}
          regionMeasurement={selectedRegionMeasurement}
          detectorResult={activeDetectorResult}
          provenanceInput={provenance}
          references={references}
          annotations={annotations}
          onClose={() => setIsExportOpen(false)}
        />
      )}

      <AudioCaptureModal
        isOpen={isCaptureOpen}
        initialReferenceUrl={capturePrefillUrl}
        onCapturedFile={(file, meta) => void handleCapturedAudioFile(file, meta)}
        onClose={() => setIsCaptureOpen(false)}
      />
    </div>
  );
}
