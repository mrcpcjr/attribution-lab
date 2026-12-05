import React from 'react';
import { AlertTriangle, FlaskConical, Loader2, ShieldAlert, UploadCloud } from 'lucide-react';
import type { DetectorResult, DetectorStatus, LoadedAudioTrack } from '../../types/analysis';
import { formatTimestamp } from '../../audio/dsp';

interface DetectionModePanelProps {
  track: LoadedAudioTrack;
  detectorStatus: DetectorStatus;
  detectorResult: DetectorResult | null;
  isAnalyzingDetector: boolean;
  detectorError: string | null;
  isDemoMode: boolean;
  onToggleDemoMode: () => void;
  onInitiateExternalAnalysis: () => void;
  onJumpToSegment: (startSec: number, endSec: number) => void;
}

export const DetectionModePanel: React.FC<DetectionModePanelProps> = ({
  track,
  detectorStatus,
  detectorResult,
  isAnalyzingDetector,
  detectorError,
  isDemoMode,
  onToggleDemoMode,
  onInitiateExternalAnalysis,
  onJumpToSegment,
}) => {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            A. AI-Generation Detection
          </h3>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Assesses evidence consistent with synthetic or AI-assisted audio via an external validated model.
            Acoustic inspection remains fully operational without a detector.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleDemoMode}
          aria-pressed={isDemoMode}
          className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isDemoMode
              ? 'border-violet-400/70 bg-violet-500/20 text-violet-100'
              : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          {isDemoMode ? 'Exit Demo Findings Preview' : 'Preview Demo Mode Findings'}
        </button>
      </div>

      {/* Explicit Demo Mode Banner */}
      {isDemoMode && (
        <div
          role="status"
          className="rounded-lg border border-dashed border-violet-400/70 bg-violet-950/25 p-4 text-sm"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
            <div>
              <p className="font-semibold text-violet-100">
                Demo Mode Active — Sample Findings Only (Not Real Detection)
              </p>
              <p className="mt-1 text-xs leading-relaxed text-violet-200/85">
                The findings below are static sample fixtures illustrating the schema of a connected detector.
                They were not computed from &ldquo;{track.fileName}&rdquo; and do not indicate whether this audio is AI-generated or human-created.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Connection Status when not in Demo Mode */}
      {!isDemoMode && !detectorStatus.connected && (
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-slate-100">
                AI detector not connected.
              </h4>
              <p className="text-sm leading-relaxed text-slate-400">
                No external audio detection service is configured on the server. Attribution Lab does not fabricate
                probabilities, confidence scores, or generator identifications from local acoustic metrics.
              </p>
              <div className="pt-1 text-xs text-slate-400">
                <p className="font-medium text-slate-300">Connecting a real detector service:</p>
                <p className="mt-1">
                  Configure <code className="font-mono text-cyan-300">DETECTOR_API_URL</code> and{' '}
                  <code className="font-mono text-cyan-300">DETECTOR_API_KEY</code> in the server environment so credentials remain strictly server-side.
                  Alternatively, click &ldquo;Preview Demo Mode Findings&rdquo; above to inspect the output layout with explicitly labeled sample data.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Real Connected Detector Initiation Card (User Must Initiate Upload) */}
      {!isDemoMode && detectorStatus.connected && (
        <div className="rounded-lg border border-slate-800 bg-[#090D16] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h4 className="text-sm font-semibold text-slate-100">
                Connected Detector Ready: {detectorStatus.provider}
              </h4>
              <p className="mt-1 text-xs text-slate-400">
                Model version: <span className="font-mono text-slate-200">{detectorStatus.modelVersion}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                Destination: <span className="font-mono text-cyan-300">{detectorStatus.destinationHost}</span>
              </p>
            </div>

            <button
              type="button"
              disabled={isAnalyzingDetector || track.isSynthesizedSample}
              onClick={onInitiateExternalAnalysis}
              className="inline-flex items-center gap-2 rounded-md bg-violet-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {isAnalyzingDetector ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isAnalyzingDetector
                ? 'Uploading & Analyzing…'
                : `Send "${track.fileName}" to ${detectorStatus.provider}`}
            </button>
          </div>

          <div className="border-t border-slate-800 pt-3 text-xs text-slate-400 space-y-1">
            <p>
              <span className="font-medium text-slate-300">Privacy &amp; Transfer Notice:</span> No audio leaves your browser until you click the button above. Initiating analysis transmits the audio file through the server proxy to{' '}
              <span className="font-mono text-slate-200">{detectorStatus.destinationHost}</span>.
            </p>
            <p>
              <span className="font-medium text-slate-300">Supported Formats:</span>{' '}
              <span className="font-mono">{detectorStatus.supportedFormats.join(', ')}</span>
            </p>
            {detectorStatus.limitations.length > 0 && (
              <p>
                <span className="font-medium text-slate-300">Known Limitations:</span>{' '}
                {detectorStatus.limitations.join(' ')}
              </p>
            )}
          </div>

          {detectorError && (
            <div
              role="alert"
              className="rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200"
            >
              {detectorError}
            </div>
          )}
        </div>
      )}

      {/* Detector Result Display (Real OR Explicitly Labeled Demo) */}
      {detectorResult && (
        <div
          className={`rounded-lg border p-5 space-y-4 ${
            detectorResult.isDemo
              ? 'border-dashed border-violet-500/60 bg-[#0B0E18]'
              : 'border-slate-800 bg-[#090D16]'
          }`}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-100">
                {detectorResult.isDemo
                  ? 'Sample Detector Output (Demo Fixture Only)'
                  : 'External Detector Output'}
              </h4>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {detectorResult.provider} · Model {detectorResult.modelVersion} ·{' '}
                {detectorResult.scoreType === 'calibrated_probability'
                  ? 'Calibrated Probability'
                  : 'Uncalibrated Score'}
              </p>
            </div>
            <div className="font-mono text-xs tabular-nums text-slate-400">
              Analyzed: {new Date(detectorResult.analyzedAt).toLocaleString()}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 text-xs">
            <div className="space-y-2">
              <div>
                <span className="font-medium text-slate-300">Summary Finding:</span>
                <p className="mt-0.5 text-sm text-slate-100">{detectorResult.summaryLabel}</p>
              </div>
              <div>
                <span className="font-medium text-slate-300">Supported Audio Types:</span>
                <p className="mt-0.5 font-mono text-slate-400">
                  {detectorResult.supportedFormats.join(', ')}
                </p>
              </div>
              <div>
                <span className="font-medium text-slate-300">Known Limitations:</span>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-400">
                  {detectorResult.limitations.map((lim, idx) => (
                    <li key={idx}>{lim}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <span className="font-medium text-slate-300">Raw Model Output</span>
              <pre className="mt-1.5 max-h-48 overflow-auto rounded border border-slate-800 bg-[#07090E] p-3 font-mono text-[11px] leading-relaxed text-slate-200">
                {JSON.stringify(detectorResult.rawOutput, null, 2)}
              </pre>
            </div>
          </div>

          {detectorResult.segments && detectorResult.segments.length > 0 && (
            <div className="border-t border-slate-800 pt-4">
              <h5 className="mb-2 text-xs font-semibold text-slate-200">
                Segment-Level Findings (Provided by Detector)
              </h5>
              <div className="space-y-2">
                {detectorResult.segments.map((seg, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-800 bg-[#0D111A] px-3 py-2 text-xs"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => onJumpToSegment(seg.startSec, seg.endSec)}
                        className="font-mono text-cyan-300 hover:underline cursor-pointer"
                      >
                        {formatTimestamp(seg.startSec)} – {formatTimestamp(seg.endSec)}
                      </button>
                      <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
                      <span className="font-medium text-slate-200">{seg.label}</span>
                      <p className="mt-0.5 text-slate-400">{seg.note}</p>
                    </div>
                    {seg.score !== null && (
                      <div className="font-mono tabular-nums text-violet-300">
                        {detectorResult.scoreType === 'calibrated_probability'
                          ? `Probability: ${seg.score.toFixed(2)}`
                          : `Uncalibrated score: ${seg.score.toFixed(2)}`}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
