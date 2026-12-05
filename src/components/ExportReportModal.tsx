import React, { useMemo, useState } from 'react';
import { FileCode2, FileText, X } from 'lucide-react';
import type {
  DetectorResult,
  LoadedAudioTrack,
  NeutralConclusion,
  ReferenceTrack,
  RegionMeasurement,
  UserAnnotation,
  UserProvenanceInput,
} from '../types/analysis';
import { buildJsonReport, buildMarkdownReport } from '../utils/reportExport';

interface ExportReportModalProps {
  isOpen: boolean;
  track: LoadedAudioTrack;
  regionMeasurement: RegionMeasurement | null;
  detectorResult: DetectorResult | null;
  provenanceInput: UserProvenanceInput;
  references: ReferenceTrack[];
  annotations: UserAnnotation[];
  onClose: () => void;
}

const NEUTRAL_CONCLUSIONS: NeutralConclusion[] = [
  'Evidence is inconclusive.',
  'The connected detector flagged this audio; independent verification is needed.',
  'Provenance information was supplied by the user and has not been independently verified.',
  'Acoustic and reference comparisons were reviewed; authorship remains unverified.',
];

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const ExportReportModal: React.FC<ExportReportModalProps> = ({
  isOpen,
  track,
  regionMeasurement,
  detectorResult,
  provenanceInput,
  references,
  annotations,
  onClose,
}) => {
  const [conclusion, setConclusion] = useState<NeutralConclusion>(
    'Evidence is inconclusive.'
  );
  const [additionalLimitations, setAdditionalLimitations] = useState('');

  const generatedAt = useMemo(() => new Date().toISOString(), [isOpen]);

  const markdownPreview = useMemo(() => {
    if (!isOpen) return '';
    return buildMarkdownReport({
      generatedAt,
      neutralConclusion: conclusion,
      additionalLimitations,
      track,
      regionMeasurement,
      detectorResult,
      provenanceInput,
      references,
      annotations,
    });
  }, [
    isOpen,
    generatedAt,
    conclusion,
    additionalLimitations,
    track,
    regionMeasurement,
    detectorResult,
    provenanceInput,
    references,
    annotations,
  ]);

  if (!isOpen) return null;

  const baseName = track.fileName.replace(/\.[^/.]+$/, '') || 'audio-analysis';

  const handleDownloadMd = () => {
    triggerDownload(`${baseName}-attribution-report.md`, markdownPreview, 'text/markdown;charset=utf-8');
  };

  const handleDownloadJson = () => {
    const json = buildJsonReport({
      generatedAt,
      neutralConclusion: conclusion,
      additionalLimitations,
      track,
      regionMeasurement,
      detectorResult,
      provenanceInput,
      references,
      annotations,
    });
    triggerDownload(`${baseName}-attribution-report.json`, json, 'application/json;charset=utf-8');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-report-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-lg border border-slate-700 bg-[#0D111A] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 id="export-report-title" className="text-base font-semibold text-slate-100">
              Export Attribution Analysis Report
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Includes file details, methods, acoustic results, detector status, timeline observations, annotations, and limitations.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="rounded border border-slate-800 p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <label className="block">
            <span className="mb-1.5 block font-medium text-slate-200">
              Neutral Assessment Conclusion
            </span>
            <select
              value={conclusion}
              onChange={(e) => setConclusion(e.target.value as NeutralConclusion)}
              className="w-full rounded border border-slate-700 bg-[#090D16] px-3 py-2 text-slate-100"
            >
              {NEUTRAL_CONCLUSIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block font-medium text-slate-200">
              Unresolved Questions &amp; Additional Limitations (Optional)
            </span>
            <textarea
              rows={2}
              value={additionalLimitations}
              onChange={(e) => setAdditionalLimitations(e.target.value)}
              placeholder="Note missing multitrack stems, lossy re-encoding history, or verification steps still needed..."
              className="w-full rounded border border-slate-700 bg-[#090D16] px-3 py-2 text-slate-100 placeholder:text-slate-500"
            />
          </label>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-medium text-slate-200">Report Preview (Markdown)</span>
              <span className="font-mono text-slate-400">{baseName}-attribution-report.md</span>
            </div>
            <pre className="max-h-64 overflow-auto rounded border border-slate-800 bg-[#07090E] p-3.5 font-mono text-[11px] leading-relaxed text-slate-300 whitespace-pre-wrap">
              {markdownPreview}
            </pre>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-3.5">
          <span className="text-xs text-slate-400">
            Reports never label any work as fraudulent or infringing.
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
              Download JSON
            </button>
            <button
              type="button"
              onClick={handleDownloadMd}
              className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Download Markdown
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
