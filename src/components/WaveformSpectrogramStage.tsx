import React, { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Scissors,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  DetectorSegmentFinding,
  LoadedAudioTrack,
  UserAnnotation,
} from '../types/analysis';
import { formatTimestamp } from '../audio/dsp';

interface WaveformSpectrogramStageProps {
  track: LoadedAudioTrack;
  isPlaying: boolean;
  currentTimeSec: number;
  loopRegion: boolean;
  volume: number;
  isMuted: boolean;
  selectedRegion: { startSec: number; endSec: number } | null;
  annotations: UserAnnotation[];
  detectorSegments: DetectorSegmentFinding[] | null;
  isDemoDetector: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek: (timeSec: number) => void;
  onToggleLoop: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onSelectRegion: (region: { startSec: number; endSec: number } | null) => void;
  onQuickAnnotateRegion: () => void;
}

function spectrogramColor(val: number): [number, number, number] {
  // Calibrated perceptual dark-obsidian -> slate-blue -> cyan -> soft-amber ramp
  const t = val / 255;
  if (t < 0.25) {
    const k = t / 0.25;
    return [
      Math.round(7 + k * 8),
      Math.round(9 + k * 24),
      Math.round(14 + k * 52),
    ];
  }
  if (t < 0.55) {
    const k = (t - 0.25) / 0.3;
    return [
      Math.round(15 + k * 8),
      Math.round(33 + k * 115),
      Math.round(66 + k * 124),
    ];
  }
  if (t < 0.82) {
    const k = (t - 0.55) / 0.27;
    return [
      Math.round(23 + k * 140),
      Math.round(148 + k * 74),
      Math.round(190 + k * 45),
    ];
  }
  const k = (t - 0.82) / 0.18;
  return [
    Math.round(163 + k * 88),
    Math.round(222 - k * 30),
    Math.round(235 - k * 155),
  ];
}

export const WaveformSpectrogramStage: React.FC<WaveformSpectrogramStageProps> = ({
  track,
  isPlaying,
  currentTimeSec,
  loopRegion,
  volume,
  isMuted,
  selectedRegion,
  annotations,
  detectorSegments,
  isDemoDetector,
  onTogglePlay,
  onStop,
  onSeek,
  onToggleLoop,
  onVolumeChange,
  onToggleMute,
  onSelectRegion,
  onQuickAnnotateRegion,
}) => {
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const specCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [dragStartSec, setDragStartSec] = useState<number | null>(null);
  const [dragCurrentSec, setDragCurrentSec] = useState<number | null>(null);
  const [resizeTick, setResizeTick] = useState(0);
  const [specProbe, setSpecProbe] = useState<{
    timeSec: number;
    freqHz: number;
    dbApprox: number;
  } | null>(null);

  const durationSec = track.summary.durationSec;

  useEffect(() => {
    const waveEl = waveCanvasRef.current;
    if (!waveEl || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      setResizeTick((t) => t + 1);
    });
    observer.observe(waveEl);
    return () => observer.disconnect();
  }, []);

  // Render Waveform Canvas
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 900;
    const height = canvas.clientHeight || 150;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, width, height);

    // Subtle horizontal grid lines
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.7)';
    ctx.lineWidth = 1;
    const midY = height / 2;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.moveTo(0, height * 0.25);
    ctx.lineTo(width, height * 0.25);
    ctx.moveTo(0, height * 0.75);
    ctx.lineTo(width, height * 0.75);
    ctx.stroke();

    // Detector segment overlays (only if present)
    if (detectorSegments && durationSec > 0) {
      for (const seg of detectorSegments) {
        const x1 = (seg.startSec / durationSec) * width;
        const x2 = (seg.endSec / durationSec) * width;
        ctx.fillStyle = isDemoDetector
          ? 'rgba(139, 92, 246, 0.14)'
          : 'rgba(167, 139, 250, 0.22)';
        ctx.fillRect(x1, 0, Math.max(2, x2 - x1), height);
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.65)';
        ctx.setLineDash(isDemoDetector ? [4, 3] : []);
        ctx.strokeRect(x1 + 0.5, 0.5, Math.max(1, x2 - x1 - 1), height - 1);
        ctx.setLineDash([]);
      }
    }

    // Active drag or committed region selection
    const activeRegion =
      dragStartSec !== null && dragCurrentSec !== null
        ? {
            startSec: Math.min(dragStartSec, dragCurrentSec),
            endSec: Math.max(dragStartSec, dragCurrentSec),
          }
        : selectedRegion;

    if (activeRegion && durationSec > 0 && activeRegion.endSec - activeRegion.startSec > 0.02) {
      const rx1 = (activeRegion.startSec / durationSec) * width;
      const rx2 = (activeRegion.endSec / durationSec) * width;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.15)';
      ctx.fillRect(rx1, 0, Math.max(2, rx2 - rx1), height);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(rx1, 0);
      ctx.lineTo(rx1, height);
      ctx.moveTo(rx2, 0);
      ctx.lineTo(rx2, height);
      ctx.stroke();
    }

    // Waveform amplitude bars
    const peaks = track.waveformPeaks;
    const barW = width / Math.max(1, peaks.length);
    const playProgress = durationSec > 0 ? currentTimeSec / durationSec : 0;

    for (let i = 0; i < peaks.length; i++) {
      const p = peaks[i];
      const x = i * barW;
      const ratio = i / peaks.length;
      const topY = midY - p.max * (midY - 8);
      const botY = midY - p.min * (midY - 8);
      const barH = Math.max(1.5, botY - topY);

      const isClipped = p.max >= 0.999 || p.min <= -0.999;
      if (isClipped) {
        ctx.fillStyle = '#F59E0B';
      } else if (ratio <= playProgress) {
        ctx.fillStyle = '#22D3EE';
      } else {
        ctx.fillStyle = '#38BDF866';
      }
      ctx.fillRect(x, topY, Math.max(1, barW - 0.6), barH);
    }

    // Annotation markers along top rail
    if (durationSec > 0) {
      for (const ann of annotations) {
        const ax1 = (ann.startSec / durationSec) * width;
        const ax2 = (ann.endSec / durationSec) * width;
        ctx.fillStyle = '#A78BFA';
        ctx.fillRect(ax1, 2, Math.max(4, ax2 - ax1), 4);
      }
    }

    // Playhead
    if (durationSec > 0) {
      const px = Math.max(0, Math.min(width - 1, (currentTimeSec / durationSec) * width));
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
    }
  }, [
    track,
    currentTimeSec,
    selectedRegion,
    dragStartSec,
    dragCurrentSec,
    annotations,
    detectorSegments,
    isDemoDetector,
    durationSec,
    resizeTick,
  ]);

  // Render Spectrogram Canvas (cached offscreen image stretched cleanly + playhead overlay)
  useEffect(() => {
    const canvas = specCanvasRef.current;
    if (!canvas) return;
    const { frameCount, binCount, magnitudes } = track.spectrogram;
    if (frameCount === 0 || binCount === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 900;
    const height = canvas.clientHeight || 168;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const offscreen = document.createElement('canvas');
    offscreen.width = frameCount;
    offscreen.height = binCount;
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return;

    const imgData = offCtx.createImageData(frameCount, binCount);
    const data = imgData.data;

    for (let f = 0; f < frameCount; f++) {
      for (let b = 0; b < binCount; b++) {
        // Flip vertical so low frequencies sit at bottom
        const y = binCount - 1 - b;
        const val = magnitudes[f * binCount + b];
        const [r, g, bl] = spectrogramColor(val);
        const idx = (y * frameCount + f) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = bl;
        data[idx + 3] = 255;
      }
    }
    offCtx.putImageData(imgData, 0, 0);

    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(offscreen, 0, 0, width, height);

    // Selected region outline
    if (selectedRegion && durationSec > 0) {
      const rx1 = (selectedRegion.startSec / durationSec) * width;
      const rx2 = (selectedRegion.endSec / durationSec) * width;
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.75)';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(rx1, 0, Math.max(2, rx2 - rx1), height);
    }

    // Playhead
    if (durationSec > 0) {
      const px = Math.max(0, Math.min(width - 1, (currentTimeSec / durationSec) * width));
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.stroke();
    }
  }, [track.spectrogram, currentTimeSec, selectedRegion, durationSec, resizeTick]);

  const timeFromPointer = (clientX: number, el: HTMLElement): number => {
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * durationSec;
  };

  const maxKHz = Math.round(track.spectrogram.maxFreqHz / 1000);

  return (
    <section
      id="inspector-stage"
      aria-label="Waveform and spectrogram inspector"
      className="rounded-lg border border-slate-800 bg-[#0D111A] p-5"
    >
      {/* Transport & Region Toolbar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="inline-flex items-center gap-2 rounded-md bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            onClick={onStop}
            aria-label="Stop and reset playhead"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            Stop
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            aria-pressed={loopRegion}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              loopRegion
                ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            {selectedRegion ? 'Loop Region' : 'Loop Track'}
          </button>

          <div className="ml-2 font-mono text-sm font-medium tabular-nums text-slate-100">
            <span>{formatTimestamp(currentTimeSec)}</span>
            <span className="mx-1.5 text-slate-500">/</span>
            <span className="text-slate-400">{formatTimestamp(durationSec)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {selectedRegion ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono tabular-nums text-cyan-300 whitespace-nowrap shrink-0">
                Selection: {formatTimestamp(selectedRegion.startSec)} – {formatTimestamp(selectedRegion.endSec)}
              </span>
              <button
                type="button"
                onClick={onQuickAnnotateRegion}
                className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-200 hover:bg-violet-500/25 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Scissors className="h-3 w-3" aria-hidden="true" />
                Annotate Region
              </button>
              <button
                type="button"
                onClick={() => onSelectRegion(null)}
                aria-label="Clear selected region"
                className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-xs text-slate-400 hover:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Clear
              </button>
            </div>
          ) : (
            <span className="text-xs text-slate-400">
              Click waveform to seek · Drag across waveform to select a region
            </span>
          )}

          <div className="flex items-center gap-2 sm:border-l sm:border-slate-800 sm:pl-3">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="text-slate-300 hover:text-slate-100 cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Playback volume"
              className="h-1.5 w-20 accent-cyan-400 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Waveform Canvas */}
      <div className="mb-4">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-400">
          <span className="font-medium text-slate-300">Waveform Envelope</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
            <span>Amber bars: sample peak ≥ 0.999 FS</span>
            {annotations.length > 0 && (
              <span className="text-violet-300">Top rail markers: user annotations ({annotations.length})</span>
            )}
          </div>
        </div>

        <div className="relative overflow-hidden rounded border border-slate-800 bg-[#090D16]">
          <canvas
            ref={waveCanvasRef}
            data-testid="waveform-canvas"
            className="block h-[148px] w-full cursor-crosshair touch-none"
            onPointerDown={(e) => {
              const t = timeFromPointer(e.clientX, e.currentTarget);
              setDragStartSec(t);
              setDragCurrentSec(t);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (dragStartSec === null) return;
              const t = timeFromPointer(e.clientX, e.currentTarget);
              setDragCurrentSec(t);
            }}
            onPointerUp={(e) => {
              if (dragStartSec === null) return;
              const endT = timeFromPointer(e.clientX, e.currentTarget);
              const span = Math.abs(endT - dragStartSec);
              if (span < 0.12) {
                onSeek(endT);
              } else {
                const startSec = Math.min(dragStartSec, endT);
                const endSec = Math.max(dragStartSec, endT);
                onSelectRegion({ startSec, endSec });
                onSeek(startSec);
              }
              setDragStartSec(null);
              setDragCurrentSec(null);
            }}
          />
        </div>
      </div>

      {/* STFT Spectrogram Canvas */}
      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-300">
            STFT Spectrogram (0 – {maxKHz} kHz · 2048-pt Hann Window)
          </span>
          <div className="flex items-center gap-4 font-mono tabular-nums text-slate-300">
            {specProbe ? (
              <span>
                t={formatTimestamp(specProbe.timeSec)} · {Math.round(specProbe.freqHz)} Hz · ~{specProbe.dbApprox.toFixed(0)} dB
              </span>
            ) : (
              <span className="text-slate-400">Hover spectrogram for frequency probe</span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1.5 text-slate-400">
              <span>-90 dB</span>
              <span className="inline-block h-2 w-16 rounded-xs bg-gradient-to-r from-[#07090E] via-[#1794BE] to-[#FBBF24]" />
              <span>0 dB</span>
            </span>
          </div>
        </div>

        <div className="flex overflow-hidden rounded border border-slate-800 bg-[#07090E]">
          {/* Y-axis frequency ticks */}
          <div className="flex w-11 shrink-0 flex-col justify-between border-r border-slate-800 bg-[#0A0E17] py-1.5 pr-1.5 text-right font-mono text-[10px] tabular-nums text-slate-400">
            <span>{maxKHz}k</span>
            <span>{Math.round(maxKHz * 0.75)}k</span>
            <span>{Math.round(maxKHz * 0.5)}k</span>
            <span>{Math.round(maxKHz * 0.25)}k</span>
            <span>0 Hz</span>
          </div>

          <canvas
            ref={specCanvasRef}
            data-testid="spectrogram-canvas"
            className="block h-[168px] flex-1 cursor-crosshair"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const ry = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
              const { frameCount, binCount, maxFreqHz, magnitudes } = track.spectrogram;
              const fIdx = Math.min(frameCount - 1, Math.floor(rx * frameCount));
              const bIdx = Math.min(binCount - 1, Math.floor(ry * binCount));
              const val = magnitudes[fIdx * binCount + bIdx] ?? 0;
              const dbApprox = (val / 255) * 90 - 90;
              setSpecProbe({
                timeSec: rx * durationSec,
                freqHz: ry * maxFreqHz,
                dbApprox,
              });
            }}
            onMouseLeave={() => setSpecProbe(null)}
            onClick={(e) => {
              const t = timeFromPointer(e.clientX, e.currentTarget);
              onSeek(t);
            }}
          />
        </div>
      </div>

      {/* Quick timeline preset helper */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          Signal visualizations reflect decoded PCM audio only and cannot distinguish synthesis architectures by eye.
        </span>
        {selectedRegion && (
          <button
            type="button"
            onClick={() => onSeek(selectedRegion.startSec)}
            className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Jump to selection start
          </button>
        )}
      </div>
    </section>
  );
};
