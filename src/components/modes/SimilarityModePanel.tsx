import React, { useRef, useState } from 'react';
import { AlertCircle, Link2, Loader2, MonitorSpeaker, Play, Plus, Square, Trash2 } from 'lucide-react';
import type { LoadedAudioTrack, ReferenceTrack } from '../../types/analysis';
import { computeFeatureComparison, formatTimestamp } from '../../audio/dsp';
import { ACCEPTED_AUDIO_EXTENSIONS } from '../../audio/decoder';

interface SimilarityModePanelProps {
  primaryTrack: LoadedAudioTrack;
  references: ReferenceTrack[];
  activePlaybackId: string | null;
  isDecodingRef: boolean;
  refError: string | null;
  onUploadReferences: (files: FileList) => void;
  onAddReferenceUrl: (url: string) => void;
  onOpenCaptureReference: () => void;
  onLoadSampleReferences: () => void;
  onTogglePlayTrack: (trackId: 'primary' | string) => void;
  onRemoveReference: (id: string) => void;
  onDismissRefError: () => void;
}

export const SimilarityModePanel: React.FC<SimilarityModePanelProps> = ({
  primaryTrack,
  references,
  activePlaybackId,
  isDecodingRef,
  refError,
  onUploadReferences,
  onAddReferenceUrl,
  onOpenCaptureReference,
  onLoadSampleReferences,
  onTogglePlayTrack,
  onRemoveReference,
  onDismissRefError,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [showRefUrl, setShowRefUrl] = useState(false);
  const [refUrl, setRefUrl] = useState('');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            C. Reference Similarity Comparison
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Compare the primary track side-by-side with two or more user-supplied reference files using computed acoustic features.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_AUDIO_EXTENSIONS.join(',')}
            className="sr-only"
            aria-label="Upload reference audio files"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadReferences(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isDecodingRef}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
          >
            {isDecodingRef ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Add Reference Files
          </button>
          <button
            type="button"
            disabled={isDecodingRef}
            onClick={() => setShowRefUrl((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            Add Reference URL
          </button>
          <button
            type="button"
            disabled={isDecodingRef}
            onClick={onOpenCaptureReference}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MonitorSpeaker className="h-3.5 w-3.5" aria-hidden="true" />
            Capture Tab
          </button>
          <button
            type="button"
            disabled={isDecodingRef}
            onClick={onLoadSampleReferences}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Load 2 Sample References
          </button>
        </div>
      </div>

      {showRefUrl && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!refUrl.trim() || isDecodingRef) return;
            onAddReferenceUrl(refUrl.trim());
            setRefUrl('');
          }}
          className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-[#090D16] p-3 sm:flex-row sm:items-center"
        >
          <input
            type="url"
            value={refUrl}
            disabled={isDecodingRef}
            onChange={(e) => setRefUrl(e.target.value)}
            placeholder="https://soundcloud.com/... or https://youtube.com/watch?v=... or direct MP3/WAV"
            aria-label="Reference audio URL"
            className="flex-1 rounded border border-slate-700 bg-[#0D111A] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={isDecodingRef || !refUrl.trim()}
              className="rounded bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Fetch Reference
            </button>
            <button
              type="button"
              onClick={() => setShowRefUrl(false)}
              className="rounded border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="rounded-lg border border-slate-800 bg-[#090D16] px-4 py-3 text-xs leading-relaxed text-slate-300">
        <span className="font-semibold text-slate-100">Comparison Limitations:</span>{' '}
        Acoustic similarity reflects shared spectral-band energy distributions, loudness, and brightness only.
        Similarity does not establish copying, training-data inclusion, or copyright ownership, and cannot identify a specific artist, generator, or source recording.
      </div>

      {refError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{refError}</span>
          </div>
          <button
            type="button"
            onClick={onDismissRefError}
            className="text-rose-300 hover:text-rose-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Primary Track Baseline Row */}
      <div className="rounded-lg border border-slate-800 bg-[#090D16] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs font-semibold text-cyan-300">Primary Track Baseline</span>
            <h4 className="text-sm font-medium text-slate-100">{primaryTrack.fileName}</h4>
          </div>
          <button
            type="button"
            onClick={() => onTogglePlayTrack('primary')}
            className="inline-flex items-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
          >
            {activePlaybackId === 'primary' ? (
              <>
                <Square className="h-3 w-3" aria-hidden="true" />
                Stop Primary
              </>
            ) : (
              <>
                <Play className="h-3 w-3" aria-hidden="true" />
                Audition Primary
              </>
            )}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5 font-mono tabular-nums">
          <div>
            <span className="text-slate-400 block">Duration</span>
            <span className="text-slate-100">{formatTimestamp(primaryTrack.summary.durationSec)}</span>
          </div>
          <div>
            <span className="text-slate-400 block">RMS / Peak</span>
            <span className="text-slate-100">
              {primaryTrack.summary.rmsDbfs.toFixed(1)} / {primaryTrack.summary.peakDbfs.toFixed(1)} dBFS
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Centroid Mean</span>
            <span className="text-cyan-300">{primaryTrack.summary.centroidMeanHz.toFixed(0)} Hz</span>
          </div>
          <div>
            <span className="text-slate-400 block">Flatness Mean</span>
            <span className="text-violet-300">{primaryTrack.summary.flatnessMean.toFixed(4)}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Bands (S/LM/HM/A)</span>
            <span className="text-slate-200">
              {primaryTrack.summary.bandEnergies.subBassPct.toFixed(0)}/
              {primaryTrack.summary.bandEnergies.lowMidPct.toFixed(0)}/
              {primaryTrack.summary.bandEnergies.highMidPct.toFixed(0)}/
              {primaryTrack.summary.bandEnergies.airBrilliancePct.toFixed(0)}%
            </span>
          </div>
        </div>
      </div>

      {/* Reference Tracks */}
      {references.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-800 bg-[#090D16] p-8 text-center text-sm text-slate-400">
          <p className="font-medium text-slate-200">No reference tracks loaded yet.</p>
          <p className="mt-1 text-xs">
            Upload two or more audio files above—or load the two sample references—to audition side-by-side and compare spectral profiles.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {references.length === 1 && (
            <p className="text-xs text-amber-300">
              1 reference loaded. Upload at least 1 additional reference track to compare multiple references side-by-side.
            </p>
          )}
          {references.map((ref) => {
            const cmp = computeFeatureComparison(primaryTrack.summary, ref.summary);
            const isPlayingThis = activePlaybackId === ref.id;
            const b = ref.summary.bandEnergies;

            return (
              <div
                key={ref.id}
                className="rounded-lg border border-slate-800 bg-[#090D16] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-medium text-slate-100">{ref.fileName}</h4>
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
                      {ref.summary.sampleRate} Hz · {ref.summary.numberOfChannels} ch · {(ref.fileSizeBytes / 1024).toFixed(1)} KB
                      {ref.sourcePlatform && ref.sourcePlatform !== 'direct' ? ` · ${ref.sourcePlatform}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onTogglePlayTrack(ref.id)}
                      className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        isPlayingThis
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                          : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {isPlayingThis ? (
                        <>
                          <Square className="h-3 w-3" aria-hidden="true" />
                          Stop
                        </>
                      ) : (
                        <>
                          <Play className="h-3 w-3" aria-hidden="true" />
                          Play Reference
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveReference(ref.id)}
                      aria-label={`Remove reference ${ref.fileName}`}
                      className="rounded border border-slate-800 p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-3 text-xs sm:grid-cols-5 font-mono tabular-nums">
                  <div>
                    <span className="text-slate-400 block">4-Band Cosine Sim.</span>
                    <span className="text-sm font-semibold text-cyan-300">
                      {(cmp.bandEnergyCosineSimilarity * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Centroid / Delta</span>
                    <span className="text-slate-100">
                      {ref.summary.centroidMeanHz.toFixed(0)} Hz ({cmp.centroidDeltaHz >= 0 ? '+' : ''}
                      {cmp.centroidDeltaHz.toFixed(0)})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Flatness / Delta</span>
                    <span className="text-slate-100">
                      {ref.summary.flatnessMean.toFixed(3)} ({cmp.flatnessDelta >= 0 ? '+' : ''}
                      {cmp.flatnessDelta.toFixed(3)})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">RMS / Delta</span>
                    <span className="text-slate-100">
                      {ref.summary.rmsDbfs.toFixed(1)} dBFS ({cmp.rmsDeltaDb >= 0 ? '+' : ''}
                      {cmp.rmsDeltaDb.toFixed(1)} dB)
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Duration / Delta</span>
                    <span className="text-slate-100">
                      {formatTimestamp(ref.summary.durationSec)} ({cmp.durationDeltaSec >= 0 ? '+' : ''}
                      {cmp.durationDeltaSec.toFixed(1)}s)
                    </span>
                  </div>
                </div>

                {/* Spectral band comparison bar */}
                <div>
                  <div className="mb-1 flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
                    <span>Reference 4-Band Energy Profile</span>
                    <span>
                      {b.subBassPct.toFixed(0)}% Sub · {b.lowMidPct.toFixed(0)}% Low-Mid · {b.highMidPct.toFixed(0)}% High-Mid · {b.airBrilliancePct.toFixed(0)}% Air
                    </span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                    <div style={{ width: `${b.subBassPct}%` }} className="bg-cyan-500" />
                    <div style={{ width: `${b.lowMidPct}%` }} className="bg-sky-400" />
                    <div style={{ width: `${b.highMidPct}%` }} className="bg-violet-400" />
                    <div style={{ width: `${b.airBrilliancePct}%` }} className="bg-fuchsia-400" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
