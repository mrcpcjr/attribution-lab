import type { DetectorResult } from '../types/analysis';

/**
 * Sample demo findings strictly for previewing how a connected external detector's
 * structured output appears in the Attribution Lab interface.
 * Visually and semantically separated from real detection via `isDemo: true`.
 */
export function buildDemoDetectorResult(durationSec: number): DetectorResult {
  const safeDuration = Math.max(1, durationSec);
  const seg1End = Math.min(safeDuration, Number((safeDuration * 0.38).toFixed(2)));
  const seg2Start = Number((safeDuration * 0.4).toFixed(2));
  const seg2End = Math.min(safeDuration, Number((safeDuration * 0.72).toFixed(2)));

  return {
    isDemo: true,
    provider: 'Sample Demo Detector (Simulated Interface Preview)',
    modelVersion: 'demo-schema-preview',
    destinationHost: 'local-demo-fixture (no external upload occurred)',
    supportedFormats: ['audio/wav', 'audio/mpeg', 'audio/flac'],
    limitations: [
      'DEMO OUTPUT ONLY: These sample findings are illustrative interface fixtures and were NOT computed by a real detection model.',
      'In real deployments, detector accuracy degrades under heavy lossy transcoding, pitch shifting, and hybrid stem mastering.',
      'Detector outputs cannot identify a specific generator, training dataset, or copyright owner.',
    ],
    scoreType: 'uncalibrated_score',
    analyzedAt: new Date().toISOString(),
    summaryLabel: 'Sample flag on mid-section segment (demo fixture only)',
    rawOutput: {
      notice: 'DEMO_FIXTURE_NOT_REAL_DETECTION',
      overall_uncalibrated_score: 0.64,
      score_calibration: 'uncalibrated_score',
      flagged_segments: 2,
      note: 'Displayed solely to illustrate how connected detector JSON payloads render.',
    },
    segments: [
      {
        startSec: 0,
        endSec: seg1End,
        label: 'No synthetic pattern flagged in sample fixture',
        score: 0.21,
        note: 'Demo fixture segment: low uncalibrated score; not a real model inference.',
      },
      ...(seg2End > seg2Start
        ? [
            {
              startSec: seg2Start,
              endSec: seg2End,
              label: 'Sample flagged window (demo fixture)',
              score: 0.78,
              note: 'Demo fixture segment illustrating how a detector highlights a temporal window for human review.',
            },
          ]
        : []),
    ],
  };
}
