import React from 'react';
import { FileCheck2, Info } from 'lucide-react';
import type {
  ClaimedOrigin,
  LoadedAudioTrack,
  UserProvenanceInput,
} from '../../types/analysis';

interface ProvenanceModePanelProps {
  track: LoadedAudioTrack;
  provenance: UserProvenanceInput;
  onChangeProvenance: (updated: UserProvenanceInput) => void;
}

const ORIGIN_OPTIONS: { value: ClaimedOrigin; label: string }[] = [
  { value: 'unknown', label: 'Unknown / Under Investigation' },
  { value: 'human', label: 'Human-Created (Claimed)' },
  { value: 'ai_assisted', label: 'Hybrid / AI-Assisted (Claimed)' },
  { value: 'ai_generated', label: 'AI-Generated (Claimed)' },
];

export const ProvenanceModePanel: React.FC<ProvenanceModePanelProps> = ({
  track,
  provenance,
  onChangeProvenance,
}) => {
  const meta = track.containerMetadata;
  const tagEntries = Object.entries(meta.tags);

  return (
    <div className="space-y-5">
      <div className="border-b border-slate-800 pb-4">
        <h3 className="text-base font-semibold text-slate-100">
          B. Provenance &amp; Metadata Inspection
        </h3>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Displays embedded container metadata, user-supplied generation or studio records, and cryptographic provenance indicators.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Embedded File & Container Metadata */}
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <h4 className="text-sm font-semibold text-slate-100">
              Embedded Container &amp; File Metadata
            </h4>
            <span className="font-mono text-xs text-slate-400">
              {meta.containerType}
            </span>
          </div>

          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-400">File Name</dt>
              <dd className="font-mono text-slate-100 truncate max-w-[260px]">{track.fileName}</dd>
            </div>
            {track.sourceUrl && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-400 shrink-0">Source URL</dt>
                <dd className="font-mono text-cyan-300 truncate max-w-[280px]" title={track.sourceUrl}>
                  {track.sourceUrl}
                </dd>
              </div>
            )}
            {track.sourcePlatform && track.sourcePlatform !== 'direct' && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-400 shrink-0">Source Platform</dt>
                <dd className="font-mono text-slate-200">{track.sourcePlatform}</dd>
              </div>
            )}
            {track.sourceTitle && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-400 shrink-0">Platform Title</dt>
                <dd className="font-mono text-slate-200 truncate max-w-[280px]" title={track.sourceTitle}>
                  {track.sourceTitle}
                </dd>
              </div>
            )}
            {track.sourceUploader && (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-400 shrink-0">Platform Uploader</dt>
                <dd className="font-mono text-slate-200 truncate max-w-[280px]" title={track.sourceUploader}>
                  {track.sourceUploader}
                </dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-slate-400">MIME Type / Size</dt>
              <dd className="font-mono tabular-nums text-slate-200">
                {track.mimeType} · {(track.fileSizeBytes / 1024).toFixed(1)} KB
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-400">Last Modified</dt>
              <dd className="font-mono tabular-nums text-slate-200">
                {new Date(track.lastModified).toISOString()}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-400">C2PA / JUMBF Marker</dt>
              <dd
                className={`font-mono ${
                  meta.c2paMarkerFound ? 'text-cyan-300' : 'text-slate-400'
                }`}
              >
                {meta.c2paMarkerFound
                  ? 'Signature bytes detected (unverified locally)'
                  : 'None detected'}
              </dd>
            </div>
          </dl>

          <div className="border-t border-slate-800 pt-3">
            <h5 className="mb-2 text-xs font-medium text-slate-300">
              Parsed Header Tags (ID3v2 / RIFF INFO)
            </h5>
            {tagEntries.length === 0 ? (
              <p className="text-xs text-slate-400">
                No ID3v2 or RIFF INFO text tags were present in the container header.
              </p>
            ) : (
              <dl className="space-y-1.5 text-xs">
                {tagEntries.map(([key, val]) => (
                  <div key={key} className="flex justify-between gap-4">
                    <dt className="text-slate-400">{key}</dt>
                    <dd className="font-mono text-slate-200 text-right">{val}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          <div className="rounded border border-slate-800 bg-[#0D111A] p-3 text-xs text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5 font-medium text-slate-300">
              <Info className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Verified Provenance Status
            </div>
            {meta.parserNotes.map((note, idx) => (
              <p key={idx}>{note}</p>
            ))}
          </div>
        </div>

        {/* User-Supplied Generation / Studio Record */}
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <h4 className="text-sm font-semibold text-slate-100">
              User-Supplied Generation &amp; Session Record
            </h4>
            <span className="inline-flex items-center gap-1 text-xs text-amber-300">
              <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              Unverified Self-Report
            </span>
          </div>

          <p className="text-xs text-slate-400">
            Information entered here is included in exported reports and labeled as supplied by the user without independent verification.
          </p>

          <div className="space-y-3 text-xs">
            <label className="block">
              <span className="mb-1 block font-medium text-slate-300">
                Claimed Creation Context
              </span>
              <select
                value={provenance.claimedOrigin}
                onChange={(e) =>
                  onChangeProvenance({
                    ...provenance,
                    claimedOrigin: e.target.value as ClaimedOrigin,
                  })
                }
                className="w-full rounded border border-slate-700 bg-[#0D111A] px-3 py-2 text-slate-100"
              >
                {ORIGIN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block font-medium text-slate-300">
                Creator / Submitter Identifier
              </span>
              <input
                type="text"
                value={provenance.creatorOrSubmitter}
                onChange={(e) =>
                  onChangeProvenance({
                    ...provenance,
                    creatorOrSubmitter: e.target.value,
                  })
                }
                placeholder="e.g., Studio artist, submitter name, or case reference"
                className="w-full rounded border border-slate-700 bg-[#0D111A] px-3 py-2 text-slate-100 placeholder:text-slate-500"
              />
            </label>

            <label className="block">
              <span className="mb-1 block font-medium text-slate-300">
                DAW / Production Tools Claimed
              </span>
              <input
                type="text"
                value={provenance.productionTools}
                onChange={(e) =>
                  onChangeProvenance({
                    ...provenance,
                    productionTools: e.target.value,
                  })
                }
                placeholder="e.g., Ableton Live 12, Logic Pro, hardware synths, mastering chain"
                className="w-full rounded border border-slate-700 bg-[#0D111A] px-3 py-2 text-slate-100 placeholder:text-slate-500"
              />
            </label>

            <label className="block">
              <span className="mb-1 block font-medium text-slate-300">
                Generation Model / Prompt / Stem Record (if hybrid or synthetic)
              </span>
              <input
                type="text"
                value={provenance.generationModelOrPrompt}
                onChange={(e) =>
                  onChangeProvenance({
                    ...provenance,
                    generationModelOrPrompt: e.target.value,
                  })
                }
                placeholder="e.g., Model version, seed, or which stems were synthesized vs recorded"
                className="w-full rounded border border-slate-700 bg-[#0D111A] px-3 py-2 text-slate-100 placeholder:text-slate-500"
              />
            </label>

            <label className="block">
              <span className="mb-1 block font-medium text-slate-300">
                Supporting Session Notes / Chain of Custody
              </span>
              <textarea
                rows={3}
                value={provenance.sessionNotes}
                onChange={(e) =>
                  onChangeProvenance({
                    ...provenance,
                    sessionNotes: e.target.value,
                  })
                }
                placeholder="Document project stems, export dates, or verification gaps..."
                className="w-full rounded border border-slate-700 bg-[#0D111A] px-3 py-2 text-slate-100 placeholder:text-slate-500"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
