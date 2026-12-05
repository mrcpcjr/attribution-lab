import React, { useMemo } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import type {
  DetectorResult,
  LoadedAudioTrack,
  UserAnnotation,
} from '../types/analysis';
import { formatTimestamp, measureAudioRegion } from '../audio/dsp';

interface EvidenceTimelinePanelProps {
  track: LoadedAudioTrack;
  selectedRegion: { startSec: number; endSec: number } | null;
  detectorResult: DetectorResult | null;
  annotations: UserAnnotation[];
  onSelectRegion: (region: { startSec: number; endSec: number } | null) => void;
  onSeek: (timeSec: number) => void;
  onOpenReviewForRegion: () => void;
}

const CATEGORY_LABELS: Record<UserAnnotation['category'], string> = {
  listening_note: 'Listening Note',
  artifact_observation: 'Artifact Observation',
  performance_arrangement: 'Performance / Arrangement',
  provenance_question: 'Provenance Question',
};

export const EvidenceTimelinePanel: React.FC<EvidenceTimelinePanelProps> = ({
  track,
  selectedRegion,
  detectorResult,
  annotations,
  onSelectRegion,
  onSeek,
  onOpenReviewForRegion,
}) => {
  const durationSec = track.summary.durationSec;
  const activeStart = selectedRegion ? selectedRegion.startSec : 0;
  const activeEnd = selectedRegion ? selectedRegion.endSec : durationSec;

  const regionStats = useMemo(() => {
    return measureAudioRegion(
      track.channelData,
      track.monoData,
      track.summary.sampleRate,
      activeStart,
      activeEnd
    );
  }, [track, activeStart, activeEnd]);

  const overlappingSegments = useMemo(() => {
    if (!detectorResult?.segments) return [];
    return detectorResult.segments.filter(
      (seg) => seg.endSec >= activeStart && seg.startSec <= activeEnd
    );
  }, [detectorResult, activeStart, activeEnd]);

  const overlappingAnnotations = useMemo(() => {
    return annotations.filter(
      (ann) => ann.endSec >= activeStart && ann.startSec <= activeEnd
    );
  }, [annotations, activeStart, activeEnd]);

  return (
    <section
      id="evidence-timeline"
      aria-label="Evidence timeline inspector"
      className="rounded-lg border border-slate-800 bg-[#0D111A] p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Evidence Timeline Inspector
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Inspect measured signal facts, model interpretations, and human observations independently for the selected window.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-slate-400">
            <span>Start (s)</span>
            <input
              type="number"
              min={0}
              max={durationSec}
              step={0.1}
              value={Number(activeStart.toFixed(2))}
              onChange={(e) => {
                const val = Math.max(0, Math.min(activeEnd, Number(e.target.value) || 0));
                onSelectRegion({ startSec: val, endSec: Math.max(val + 0.1, activeEnd) });
              }}
              className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono tabular-nums text-slate-100"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-400">
            <span>End (s)</span>
            <input
              type="number"
              min={0}
              max={durationSec}
              step={0.1}
              value={Number(activeEnd.toFixed(2))}
              onChange={(e) => {
                const val = Math.max(activeStart, Math.min(durationSec, Number(e.target.value) || durationSec));
                onSelectRegion({ startSec: activeStart, endSec: val });
              }}
              className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono tabular-nums text-slate-100"
            />
          </label>
          {selectedRegion && (
            <button
              type="button"
              onClick={() => onSelectRegion(null)}
              className="rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Full Track
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Column 1: Measured Facts */}
        <div className="rounded border border-slate-800 bg-[#090D16] p-4">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-semibold text-cyan-300">
              Measured Facts
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {formatTimestamp(regionStats.startSec)} – {formatTimestamp(regionStats.endSec)}
            </span>
          </div>

          <dl className="space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-400">Region RMS</dt>
              <dd className="font-mono tabular-nums text-slate-100">
                {regionStats.rmsDbfs.toFixed(2)} dBFS
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Region Peak</dt>
              <dd className="font-mono tabular-nums text-slate-100">
                {regionStats.peakDbfs.toFixed(2)} dBFS
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Clipped Samples</dt>
              <dd className="font-mono tabular-nums text-slate-100">
                {regionStats.clippedSamples}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Mean Spectral Centroid</dt>
              <dd className="font-mono tabular-nums text-cyan-300">
                {regionStats.centroidMeanHz.toFixed(1)} Hz
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Mean Spectral Flatness</dt>
              <dd className="font-mono tabular-nums text-violet-300">
                {regionStats.flatnessMean.toFixed(4)}
              </dd>
            </div>
            <div className="border-t border-slate-800/80 pt-2 text-[11px] text-slate-400">
              Band Share: {regionStats.bandEnergies.subBassPct.toFixed(0)}% Sub ·{' '}
              {regionStats.bandEnergies.lowMidPct.toFixed(0)}% Low-Mid ·{' '}
              {regionStats.bandEnergies.highMidPct.toFixed(0)}% High-Mid ·{' '}
              {regionStats.bandEnergies.airBrilliancePct.toFixed(0)}% Air
            </div>
          </dl>
        </div>

        {/* Column 2: Model Interpretation */}
        <div className="rounded border border-slate-800 bg-[#090D16] p-4">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-semibold text-violet-300">
              Model Interpretation
            </span>
            <span className="font-mono text-xs text-slate-400">
              {detectorResult
                ? detectorResult.isDemo
                  ? 'Demo Fixture'
                  : detectorResult.provider
                : 'Not Connected'}
            </span>
          </div>

          {!detectorResult ? (
            <div className="text-xs leading-relaxed text-slate-400">
              <p className="font-medium text-slate-200">AI detector not connected.</p>
              <p className="mt-1">
                No external detection model has analyzed this window. Acoustic measurements on the left remain strictly descriptive.
              </p>
            </div>
          ) : detectorResult.segments && detectorResult.segments.length > 0 ? (
            <div className="space-y-2.5 text-xs">
              {detectorResult.isDemo && (
                <p className="font-medium text-amber-300">
                  Demo Mode sample findings (not real model inference):
                </p>
              )}
              {overlappingSegments.length === 0 ? (
                <p className="text-slate-400">
                  No detector segment findings overlap {formatTimestamp(activeStart)} – {formatTimestamp(activeEnd)}.
                </p>
              ) : (
                overlappingSegments.map((seg, i) => (
                  <div
                    key={`${seg.startSec}-${i}`}
                    className="rounded border border-slate-800 bg-[#0D111A] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-violet-300">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRegion({ startSec: seg.startSec, endSec: seg.endSec });
                          onSeek(seg.startSec);
                        }}
                        className="hover:underline cursor-pointer"
                      >
                        {formatTimestamp(seg.startSec)} – {formatTimestamp(seg.endSec)}
                      </button>
                      {seg.score !== null && (
                        <span>
                          {detectorResult.scoreType === 'calibrated_probability'
                            ? `p=${seg.score.toFixed(2)}`
                            : `score=${seg.score.toFixed(2)}`}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-medium text-slate-200">{seg.label}</p>
                    <p className="mt-0.5 text-slate-400">{seg.note}</p>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-400">
              <p className="text-slate-200">{detectorResult.summaryLabel}</p>
              <p className="mt-1">
                The connected detector returned track-level output without segment-level timestamps.
              </p>
            </div>
          )}
        </div>

        {/* Column 3: User Observations */}
        <div className="rounded border border-slate-800 bg-[#090D16] p-4">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-semibold text-slate-200">
              User Observations
            </span>
            <button
              type="button"
              onClick={onOpenReviewForRegion}
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Note
            </button>
          </div>

          {overlappingAnnotations.length === 0 ? (
            <div className="text-xs text-slate-400">
              <p>No user annotations recorded for this timeframe.</p>
              <p className="mt-1">
                Select a region on the waveform and record listening observations in Human Review.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {overlappingAnnotations.map((ann) => (
                <li
                  key={ann.id}
                  className="rounded border border-slate-800 bg-[#0D111A] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectRegion({ startSec: ann.startSec, endSec: ann.endSec });
                        onSeek(ann.startSec);
                      }}
                      className="font-mono text-cyan-300 hover:underline cursor-pointer"
                    >
                      {formatTimestamp(ann.startSec)} – {formatTimestamp(ann.endSec)}
                    </button>
                    <span className="text-slate-400">{CATEGORY_LABELS[ann.category]}</span>
                  </div>
                  <p className="mt-1 text-slate-200">{ann.note}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
};
