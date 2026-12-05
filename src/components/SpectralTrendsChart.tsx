import React, { useMemo, useState } from 'react';
import type { SpectralFrameMetric } from '../types/analysis';
import { formatTimestamp } from '../audio/dsp';

interface SpectralTrendsChartProps {
  series: SpectralFrameMetric[];
  durationSec: number;
  currentTimeSec: number;
  selectedRegion: { startSec: number; endSec: number } | null;
  onSeek: (timeSec: number) => void;
}

export const SpectralTrendsChart: React.FC<SpectralTrendsChartProps> = ({
  series,
  durationSec,
  currentTimeSec,
  selectedRegion,
  onSeek,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 960;
  const height = 156;
  const padLeft = 46;
  const padRight = 46;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { centroidPath, flatnessPath, maxCentroid } = useMemo(() => {
    if (series.length === 0) {
      return { centroidPath: '', flatnessPath: '', maxCentroid: 8000 };
    }
    const maxC = Math.max(
      2000,
      Math.ceil(Math.max(...series.map((s) => s.centroidHz)) / 1000) * 1000
    );

    const cPts: string[] = [];
    const fPts: string[] = [];

    for (let i = 0; i < series.length; i++) {
      const pt = series[i];
      const x =
        padLeft +
        (durationSec > 0 ? (pt.timeSec / durationSec) * plotW : (i / Math.max(1, series.length - 1)) * plotW);
      const yC = padTop + plotH - (Math.min(maxC, pt.centroidHz) / maxC) * plotH;
      const yF = padTop + plotH - Math.min(1, Math.max(0, pt.flatness)) * plotH;

      cPts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yC.toFixed(1)}`);
      fPts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yF.toFixed(1)}`);
    }

    return {
      centroidPath: cPts.join(' '),
      flatnessPath: fPts.join(' '),
      maxCentroid: maxC,
    };
  }, [series, durationSec, plotW, plotH]);

  const activePoint = hoverIdx !== null ? series[hoverIdx] : null;
  const playheadX =
    padLeft + (durationSec > 0 ? (currentTimeSec / durationSec) * plotW : 0);

  return (
    <div className="rounded-lg border border-slate-800 bg-[#0D111A] p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4">
          <span className="font-semibold text-slate-200">
            Spectral Centroid &amp; Flatness Over Time
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-cyan-300">
            <span className="inline-block h-0.5 w-3 bg-cyan-400" aria-hidden="true" />
            Centroid (Hz)
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-violet-300">
            <span className="inline-block h-0.5 w-3 border-t border-dashed border-violet-400" aria-hidden="true" />
            Flatness (0–1)
          </span>
        </div>

        <div className="font-mono tabular-nums text-slate-300">
          {activePoint ? (
            <span>
              t={formatTimestamp(activePoint.timeSec)} · Centroid {activePoint.centroidHz.toFixed(0)} Hz · Flatness {activePoint.flatness.toFixed(3)} · {activePoint.rmsDbfs.toFixed(1)} dBFS
            </span>
          ) : (
            <span className="text-slate-400">Hover chart to inspect frame telemetry</span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-40 w-full cursor-crosshair select-none"
        role="img"
        aria-label="Spectral centroid and flatness time-series chart"
        onMouseMove={(e) => {
          if (series.length === 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const ratio = Math.max(0, Math.min(1, (relX - padLeft) / plotW));
          const idx = Math.min(series.length - 1, Math.round(ratio * (series.length - 1)));
          setHoverIdx(idx);
        }}
        onMouseLeave={() => setHoverIdx(null)}
        onClick={(e) => {
          if (durationSec <= 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const ratio = Math.max(0, Math.min(1, (relX - padLeft) / plotW));
          onSeek(ratio * durationSec);
        }}
      >
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padTop + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                y1={y}
                x2={padLeft + plotW}
                y2={y}
                stroke="#1E293B"
                strokeWidth="1"
              />
              {t === 0 || t === 0.5 || t === 1 ? (
                <>
                  <text
                    x={padLeft - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-500 font-mono text-[9px]"
                  >
                    {Math.round(maxCentroid * t)}
                  </text>
                  <text
                    x={padLeft + plotW + 6}
                    y={y + 3}
                    textAnchor="start"
                    className="fill-slate-500 font-mono text-[9px]"
                  >
                    {t.toFixed(1)}
                  </text>
                </>
              ) : null}
            </g>
          );
        })}

        {/* Selected region shading */}
        {selectedRegion && durationSec > 0 && (
          <rect
            x={padLeft + (selectedRegion.startSec / durationSec) * plotW}
            y={padTop}
            width={Math.max(
              2,
              ((selectedRegion.endSec - selectedRegion.startSec) / durationSec) * plotW
            )}
            height={plotH}
            fill="rgba(34, 211, 238, 0.1)"
          />
        )}

        {/* Spectral Flatness (dashed violet) */}
        {flatnessPath && (
          <path
            d={flatnessPath}
            fill="none"
            stroke="#A78BFA"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
        )}

        {/* Spectral Centroid (solid cyan) */}
        {centroidPath && (
          <path
            d={centroidPath}
            fill="none"
            stroke="#22D3EE"
            strokeWidth="1.75"
          />
        )}

        {/* Hover hairline */}
        {activePoint && durationSec > 0 && (
          <line
            x1={padLeft + (activePoint.timeSec / durationSec) * plotW}
            y1={padTop}
            x2={padLeft + (activePoint.timeSec / durationSec) * plotW}
            y2={padTop + plotH}
            stroke="#94A3B8"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
        )}

        {/* Playhead */}
        <line
          x1={playheadX}
          y1={padTop}
          x2={playheadX}
          y2={padTop + plotH}
          stroke="#F8FAFC"
          strokeWidth="1.25"
        />

        {/* Time axis labels */}
        <text
          x={padLeft}
          y={height - 8}
          textAnchor="start"
          className="fill-slate-500 font-mono text-[9px]"
        >
          00:00.00
        </text>
        <text
          x={padLeft + plotW / 2}
          y={height - 8}
          textAnchor="middle"
          className="fill-slate-500 font-mono text-[9px]"
        >
          {formatTimestamp(durationSec / 2)}
        </text>
        <text
          x={padLeft + plotW}
          y={height - 8}
          textAnchor="end"
          className="fill-slate-500 font-mono text-[9px]"
        >
          {formatTimestamp(durationSec)}
        </text>
      </svg>
    </div>
  );
};
