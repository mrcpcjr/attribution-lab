import React from 'react';
import type { LoadedAudioTrack } from '../types/analysis';
import { formatTimestamp } from '../audio/dsp';

interface AcousticSummaryStripProps {
  track: LoadedAudioTrack;
}

export const AcousticSummaryStrip: React.FC<AcousticSummaryStripProps> = ({ track }) => {
  const { summary } = track;
  const bands = summary.bandEnergies;
  const hasClipping = summary.clippedSamples > 0;

  return (
    <section
      aria-label="Measured acoustic summary"
      className="rounded-lg border border-slate-800 bg-[#0D111A] p-5"
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-800/80 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Measured Acoustic Characteristics (Full Track)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Computed locally from decoded PCM samples. These measurements describe signal properties only and are not proof of AI generation.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-400">
          <span>{track.containerMetadata.containerType}</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>{(track.fileSizeBytes / 1024).toFixed(1)} KB</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="border-r border-slate-800/70 pr-3 last:border-r-0">
          <div className="text-xs text-slate-400">Duration</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
            {formatTimestamp(summary.durationSec)}
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
            {summary.sampleRate.toLocaleString()} Hz · {summary.numberOfChannels} ch
          </div>
        </div>

        <div className="border-r border-slate-800/70 pr-3 last:border-r-0">
          <div className="text-xs text-slate-400">RMS Amplitude</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-cyan-300">
            {summary.rmsDbfs.toFixed(2)} <span className="text-xs font-normal text-slate-400">dBFS</span>
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
            Crest: {summary.crestFactorDb.toFixed(1)} dB
          </div>
        </div>

        <div className="border-r border-slate-800/70 pr-3 last:border-r-0">
          <div className="text-xs text-slate-400">Peak Level</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
            {summary.peakDbfs.toFixed(2)} <span className="text-xs font-normal text-slate-400">dBFS</span>
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
            {summary.totalSamples.toLocaleString()} frames
          </div>
        </div>

        <div className="border-r border-slate-800/70 pr-3 last:border-r-0">
          <div className="text-xs text-slate-400">Clipping Indicator</div>
          <div
            className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
              hasClipping ? 'text-amber-300' : 'text-slate-100'
            }`}
          >
            {hasClipping ? `${summary.clippedSamples} samples` : 'None'}
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
            {hasClipping
              ? `${summary.clippingEvents} contiguous event(s)`
              : 'Peak below 0.999 FS'}
          </div>
        </div>

        <div className="border-r border-slate-800/70 pr-3 last:border-r-0">
          <div className="text-xs text-slate-400">Spectral Centroid</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-cyan-300">
            {summary.centroidMeanHz.toFixed(0)} <span className="text-xs font-normal text-slate-400">Hz</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-400">Mean brightness</div>
        </div>

        <div>
          <div className="text-xs text-slate-400">Spectral Flatness</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-violet-300">
            {summary.flatnessMean.toFixed(4)}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">0 tonal · 1 noise-like</div>
        </div>
      </div>

      {/* 4-band frequency energy distribution */}
      <div className="mt-5 border-t border-slate-800/80 pt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-300">Frequency-Energy Distribution</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums text-slate-300">
            <span>
              <span className="inline-block h-2 w-2 rounded-xs bg-cyan-500 mr-1.5" aria-hidden="true" />
              Sub/Bass (20–250 Hz): {bands.subBassPct.toFixed(1)}%
            </span>
            <span>
              <span className="inline-block h-2 w-2 rounded-xs bg-sky-400 mr-1.5" aria-hidden="true" />
              Low-Mid (250–2k Hz): {bands.lowMidPct.toFixed(1)}%
            </span>
            <span>
              <span className="inline-block h-2 w-2 rounded-xs bg-violet-400 mr-1.5" aria-hidden="true" />
              High-Mid (2k–6k Hz): {bands.highMidPct.toFixed(1)}%
            </span>
            <span>
              <span className="inline-block h-2 w-2 rounded-xs bg-fuchsia-400 mr-1.5" aria-hidden="true" />
              Air (6k–20k Hz): {bands.airBrilliancePct.toFixed(1)}%
            </span>
          </div>
        </div>

        <div
          className="flex h-2.5 w-full overflow-hidden rounded-sm bg-slate-900"
          role="img"
          aria-label={`Frequency energy distribution: Sub/Bass ${bands.subBassPct.toFixed(1)} percent, Low-Mid ${bands.lowMidPct.toFixed(1)} percent, High-Mid ${bands.highMidPct.toFixed(1)} percent, Air ${bands.airBrilliancePct.toFixed(1)} percent`}
        >
          <div
            style={{ width: `${bands.subBassPct}%` }}
            className="bg-cyan-500 transition-[width] duration-200"
          />
          <div
            style={{ width: `${bands.lowMidPct}%` }}
            className="bg-sky-400 transition-[width] duration-200"
          />
          <div
            style={{ width: `${bands.highMidPct}%` }}
            className="bg-violet-400 transition-[width] duration-200"
          />
          <div
            style={{ width: `${bands.airBrilliancePct}%` }}
            className="bg-fuchsia-400 transition-[width] duration-200"
          />
        </div>
      </div>
    </section>
  );
};
