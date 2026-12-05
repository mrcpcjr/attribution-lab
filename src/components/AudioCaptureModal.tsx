import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Mic,
  MonitorSpeaker,
  Square,
  X,
} from 'lucide-react';
import { formatTimestamp } from '../audio/dsp';
import { encodePcmChunksToWavBuffer } from '../audio/wavEncoder';

interface AudioCaptureModalProps {
  isOpen: boolean;
  initialReferenceUrl?: string;
  onCapturedFile: (
    file: File,
    meta: {
      sourceUrl?: string;
      sourcePlatform: string;
      sourceTitle?: string;
    }
  ) => void;
  onClose: () => void;
}

const MAX_CAPTURE_SECONDS = 300; // 5 minutes max (~57 MB lossless stereo 48 kHz WAV)

type CaptureMode = 'tab' | 'mic';

function isDisplayCaptureBlockedByPolicy(): boolean {
  if (typeof document === 'undefined') return false;
  const docAny = document as unknown as {
    permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
    featurePolicy?: { allowsFeature?: (feature: string) => boolean };
  };
  const policy = docAny.permissionsPolicy || docAny.featurePolicy;
  if (policy && typeof policy.allowsFeature === 'function') {
    try {
      return policy.allowsFeature('display-capture') === false;
    } catch {
      return false;
    }
  }
  return false;
}

function getSafeExternalHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export const AudioCaptureModal: React.FC<AudioCaptureModalProps> = ({
  isOpen,
  initialReferenceUrl = '',
  onCapturedFile,
  onClose,
}) => {
  const [mode, setMode] = useState<CaptureMode>('tab');
  const [referenceUrl, setReferenceUrl] = useState(initialReferenceUrl);
  const [trackLabel, setTrackLabel] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levelPct, setLevelPct] = useState(0);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [needsStandaloneTab, setNeedsStandaloneTab] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);
  const leftChunksRef = useRef<Float32Array[]>([]);
  const rightChunksRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef<number>(48000);
  const timerRef = useRef<number | null>(null);
  const startMsRef = useRef<number>(0);
  const isFinalizingRef = useRef<boolean>(false);

  const policyRestricted = useMemo(() => {
    if (!isOpen) return false;
    return isDisplayCaptureBlockedByPolicy();
  }, [isOpen]);

  const safeRefLink = useMemo(() => getSafeExternalHttpUrl(referenceUrl), [referenceUrl]);

  useEffect(() => {
    if (isOpen) {
      setReferenceUrl(initialReferenceUrl);
      setCaptureError(null);
      setNeedsStandaloneTab(false);
    }
  }, [initialReferenceUrl, isOpen]);

  const cleanupAudioGraph = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    if (zeroGainRef.current) {
      try {
        zeroGainRef.current.disconnect();
      } catch {
        // ignore
      }
      zeroGainRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setLevelPct(0);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      cleanupAudioGraph();
      leftChunksRef.current = [];
      rightChunksRef.current = [];
      setIsRecording(false);
      setElapsedSec(0);
    }
    return () => {
      cleanupAudioGraph();
    };
  }, [cleanupAudioGraph, isOpen]);

  const finishRecording = useCallback(() => {
    if (isFinalizingRef.current) return;
    isFinalizingRef.current = true;

    const capturedLeft = leftChunksRef.current;
    const capturedRight = rightChunksRef.current;
    const sampleRate = sampleRateRef.current;
    const capturedMode = mode;
    const capturedRefUrl = getSafeExternalHttpUrl(referenceUrl) || undefined;
    const capturedTitle = trackLabel.trim() || undefined;

    leftChunksRef.current = [];
    rightChunksRef.current = [];
    cleanupAudioGraph();
    setIsRecording(false);
    setElapsedSec(0);

    const totalSamples = capturedLeft.reduce((sum, arr) => sum + arr.length, 0);
    if (totalSamples === 0) {
      isFinalizingRef.current = false;
      setCaptureError(
        'No audio frames were captured. Make sure audio is playing in the selected tab or input and try again.'
      );
      return;
    }

    const platformLabel =
      capturedMode === 'tab' ? 'Browser Tab Capture' : 'Line-In / Microphone Capture';
    const wavBuffer = encodePcmChunksToWavBuffer(
      capturedLeft,
      capturedRight,
      sampleRate,
      {
        title: capturedTitle || `${platformLabel} (${new Date().toISOString().slice(0, 10)})`,
        software: `Attribution Lab Lossless PCM Capture (${platformLabel})`,
        comment: capturedRefUrl ? `Source URL: ${capturedRefUrl}` : undefined,
      }
    );

    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safeTitle = capturedTitle
      ? capturedTitle.replace(/[/\\?%*:|"<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
      : `${capturedMode === 'tab' ? 'tab-capture' : 'line-capture'}-${stamp}`;
    const file = new File([wavBuffer], `${safeTitle}.wav`, {
      type: 'audio/wav',
      lastModified: Date.now(),
    });

    isFinalizingRef.current = false;
    onCapturedFile(file, {
      sourceUrl: capturedRefUrl,
      sourcePlatform: platformLabel,
      sourceTitle: capturedTitle,
    });
    onClose();
  }, [cleanupAudioGraph, mode, onCapturedFile, onClose, referenceUrl, trackLabel]);

  const startCapture = async () => {
    setCaptureError(null);
    setNeedsStandaloneTab(false);
    isFinalizingRef.current = false;

    if (!navigator.mediaDevices) {
      setCaptureError('This browser environment does not expose media capture APIs.');
      return;
    }

    let policyBlocked = false;

    try {
      let stream: MediaStream;
      if (mode === 'tab') {
        if (
          policyRestricted ||
          typeof navigator.mediaDevices.getDisplayMedia !== 'function'
        ) {
          policyBlocked = true;
          setNeedsStandaloneTab(true);
          setCaptureError(
            'Browser tab capture is restricted inside this embedded frame. Click "Open Attribution Lab in New Tab" below to capture a YouTube tab directly, or switch to Mic / Loopback Input.'
          );
          return;
        }
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (/permission|policy|disallowed|not allowed/i.test(msg)) {
            policyBlocked = true;
            setNeedsStandaloneTab(true);
          }
          throw err;
        }
        // Discard video frames immediately — we only analyze audio
        stream.getVideoTracks().forEach((vt) => vt.stop());
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      }

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        setCaptureError(
          mode === 'tab'
            ? 'No audio track was shared. Re-try and enable "Also share tab audio" when choosing your YouTube or browser tab.'
            : 'No microphone or line-in audio track was provided.'
        );
        return;
      }

      const audioOnlyStream = new MediaStream(audioTracks);
      streamRef.current = audioOnlyStream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      audioCtxRef.current = ctx;
      sampleRateRef.current = ctx.sampleRate;

      const source = ctx.createMediaStreamSource(audioOnlyStream);
      const processor = ctx.createScriptProcessor(4096, 2, 2);
      const zeroGain = ctx.createGain();
      zeroGain.gain.value = 0;

      leftChunksRef.current = [];
      rightChunksRef.current = [];

      processor.onaudioprocess = (event) => {
        const inputBuffer = event.inputBuffer;
        const left = inputBuffer.getChannelData(0);
        const right =
          inputBuffer.numberOfChannels > 1 ? inputBuffer.getChannelData(1) : left;

        leftChunksRef.current.push(new Float32Array(left));
        rightChunksRef.current.push(new Float32Array(right));

        let sumSq = 0;
        for (let i = 0; i < left.length; i += 4) {
          const s = 0.5 * (left[i] + right[i]);
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, Math.ceil(left.length / 4)));
        setLevelPct(Math.min(100, Math.round(rms * 320)));
      };

      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(ctx.destination);

      sourceRef.current = source;
      processorRef.current = processor;
      zeroGainRef.current = zeroGain;

      audioTracks[0].onended = () => {
        finishRecording();
      };

      startMsRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        const sec = (Date.now() - startMsRef.current) / 1000;
        setElapsedSec(sec);
        if (sec >= MAX_CAPTURE_SECONDS) {
          finishRecording();
        }
      }, 200);
    } catch (err) {
      cleanupAudioGraph();
      setIsRecording(false);
      const msg =
        err instanceof Error ? err.message : 'Unable to start audio capture.';
      if (policyBlocked) {
        setCaptureError(
          'Browser tab capture was blocked by iframe permissions policy. Open Attribution Lab in a standalone browser tab using the link below, or switch to Mic / Loopback Input.'
        );
      } else if (/cancel|dismiss|denied by system/i.test(msg)) {
        setCaptureError('Audio capture was canceled or denied by the browser.');
      } else {
        setCaptureError(msg);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="audio-capture-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-700 bg-[#0D111A] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <MonitorSpeaker className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h2 id="audio-capture-title" className="text-sm font-semibold text-slate-100">
              Capture Playing Browser Tab or Line-In Audio
            </h2>
          </div>
          <button
            type="button"
            disabled={isRecording}
            onClick={onClose}
            aria-label="Close capture modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4 text-xs">
          <p className="leading-relaxed text-slate-300">
            Bypasses server IP blocks and bot checks completely by recording lossless PCM (WAV) directly from a playing browser tab or audio input inside your own browser.
          </p>

          <ol className="space-y-1 rounded border border-slate-800 bg-[#090D16] px-3 py-2.5 text-[11px] text-slate-300 list-decimal list-inside">
            <li>Open and cue the track in another browser tab (e.g., YouTube).</li>
            <li>Click <strong className="text-slate-100">Choose Tab &amp; Start Capture</strong>, pick that tab, and enable <strong className="text-slate-100">Also share tab audio</strong>.</li>
            <li>Play the section to inspect, then click <strong className="text-slate-100">Stop &amp; Analyze Audio</strong>.</li>
          </ol>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isRecording}
              onClick={() => setMode('tab')}
              className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 font-medium transition-colors cursor-pointer ${
                mode === 'tab'
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-700 bg-[#090D16] text-slate-300 hover:bg-slate-900'
              }`}
            >
              <MonitorSpeaker className="h-3.5 w-3.5" aria-hidden="true" />
              Browser Tab Audio
            </button>
            <button
              type="button"
              disabled={isRecording}
              onClick={() => setMode('mic')}
              className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 font-medium transition-colors cursor-pointer ${
                mode === 'mic'
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-700 bg-[#090D16] text-slate-300 hover:bg-slate-900'
              }`}
            >
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              Mic / Loopback Input
            </button>
          </div>

          {mode === 'tab' && policyRestricted && !captureError && typeof window !== 'undefined' && (
            <div className="space-y-2 rounded border border-amber-500/40 bg-amber-950/25 p-3 text-amber-200">
              <p>
                This embedded preview frame restricts browser tab capture. Open Attribution Lab in a standalone browser tab to capture YouTube tabs directly, or switch to Mic / Loopback Input.
              </p>
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded border border-cyan-500/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Open Attribution Lab in New Tab
              </a>
            </div>
          )}

          <div className="space-y-2.5">
            <label className="block">
              <span className="mb-1 block text-slate-400">
                Optional Track Label (for filename &amp; report)
              </span>
              <input
                type="text"
                value={trackLabel}
                disabled={isRecording}
                onChange={(e) => setTrackLabel(e.target.value)}
                placeholder="e.g., YouTube suspect mix clip"
                className="w-full rounded border border-slate-700 bg-[#090D16] px-3 py-1.5 text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="capture-ref-url" className="text-slate-400">
                  Optional Reference URL (recorded in Provenance)
                </label>
                {safeRefLink && (
                  <a
                    href={safeRefLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200"
                  >
                    Open URL in Tab
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
              <input
                id="capture-ref-url"
                type="url"
                value={referenceUrl}
                disabled={isRecording}
                onChange={(e) => setReferenceUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full rounded border border-slate-700 bg-[#090D16] px-3 py-1.5 font-mono text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          {captureError && (
            <div
              role="alert"
              className="space-y-2 rounded border border-rose-500/40 bg-rose-950/30 p-3 text-rose-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>{captureError}</span>
              </div>
              {needsStandaloneTab && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded border border-cyan-500/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Attribution Lab in New Tab
                </a>
              )}
            </div>
          )}

          {isRecording && (
            <div className="space-y-2 rounded border border-cyan-500/40 bg-cyan-950/20 p-3">
              <div className="flex items-center justify-between font-mono tabular-nums">
                <span className="flex items-center gap-2 text-cyan-200 font-semibold">
                  <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                  Capturing Lossless PCM…
                </span>
                <span className="text-slate-200">
                  {formatTimestamp(elapsedSec)} / {formatTimestamp(MAX_CAPTURE_SECONDS)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded bg-slate-900">
                <div
                  style={{ width: `${levelPct}%` }}
                  className="h-full bg-gradient-to-r from-cyan-500 via-sky-400 to-amber-400 transition-all duration-75"
                />
              </div>
              <p className="text-[11px] text-slate-400">
                Play the target track in your selected source, then click “Stop &amp; Analyze Audio”.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-800 px-5 py-3.5">
          {!isRecording ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void startCapture()}
                className="inline-flex items-center gap-2 rounded-md bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                {mode === 'tab' ? (
                  <MonitorSpeaker className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {mode === 'tab' ? 'Choose Tab & Start Capture' : 'Start Mic / Line Capture'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={finishRecording}
              className="inline-flex items-center gap-2 rounded-md bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              Stop &amp; Analyze Audio
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
