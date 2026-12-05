import type {
  DetectorResult,
  FeatureComparisonResult,
  LoadedAudioTrack,
  NeutralConclusion,
  ReferenceTrack,
  RegionMeasurement,
  UserAnnotation,
  UserProvenanceInput,
} from '../types/analysis';
import { computeFeatureComparison, formatTimestamp } from '../audio/dsp';

export interface AnalysisReportPayload {
  generatedAt: string;
  neutralConclusion: NeutralConclusion;
  additionalLimitations: string;
  track: LoadedAudioTrack;
  regionMeasurement: RegionMeasurement | null;
  detectorResult: DetectorResult | null;
  provenanceInput: UserProvenanceInput;
  references: ReferenceTrack[];
  annotations: UserAnnotation[];
}

export function buildJsonReport(payload: AnalysisReportPayload): string {
  const comparisons = payload.references.map((ref) => ({
    referenceFile: ref.fileName,
    durationSec: ref.summary.durationSec,
    sampleRate: ref.summary.sampleRate,
    comparison: computeFeatureComparison(payload.track.summary, ref.summary),
    disclaimer:
      'Acoustic feature similarity does not establish copying, training-data inclusion, or ownership.',
  }));

  const reportObj = {
    schema: 'attribution-lab-report/1.0',
    generatedAt: payload.generatedAt,
    conclusion: payload.neutralConclusion,
    epistemicNotice:
      'Acoustic measurements, provenance records, reference similarity, and detector outputs are presented separately. None of these measurements alone reliably prove authorship, training sources, generator identity, or copyright ownership.',
    fileDetails: {
      fileName: payload.track.fileName,
      fileSizeBytes: payload.track.fileSizeBytes,
      mimeType: payload.track.mimeType,
      isSynthesizedSample: payload.track.isSynthesizedSample,
      ...(payload.track.sourceUrl ? { sourceUrl: payload.track.sourceUrl } : {}),
      ...(payload.track.sourcePlatform ? { sourcePlatform: payload.track.sourcePlatform } : {}),
      ...(payload.track.sourceTitle ? { sourceTitle: payload.track.sourceTitle } : {}),
      ...(payload.track.sourceUploader ? { sourceUploader: payload.track.sourceUploader } : {}),
      containerMetadata: payload.track.containerMetadata,
    },
    analysisMethods: {
      localAcousticDsp: 'Web Audio API PCM decoding + Hann-windowed STFT (2048-pt FFT), RMS/Peak dBFS, clipping scan, spectral centroid, spectral flatness, 4-band spectral energy distribution',
      aiDetectorStatus: payload.detectorResult
        ? payload.detectorResult.isDemo
          ? 'Demo Mode fixture preview (not real detection)'
          : `Connected external detector: ${payload.detectorResult.provider} (${payload.detectorResult.modelVersion})`
        : 'AI detector not connected',
      provenanceInspection: 'Client-side RIFF/ID3/container header inspection + user-supplied records',
      referenceComparisonCount: payload.references.length,
    },
    measuredResults: payload.track.summary,
    detectorOutput: payload.detectorResult
      ? payload.detectorResult
      : { status: 'AI detector not connected.' },
    provenanceRecords: {
      verificationStatus:
        'Provenance information was supplied by the user and has not been independently verified.',
      containerMetadata: payload.track.containerMetadata,
      userSuppliedRecord: payload.provenanceInput,
    },
    selectedRegionObservation: payload.regionMeasurement,
    referenceComparisons: comparisons,
    userAnnotations: payload.annotations,
    limitationsAndUnresolvedQuestions: [
      'Local signal metrics (RMS, peak, clipping, spectral centroid, spectral flatness) describe acoustic properties only and are not proof of AI generation or human authorship.',
      'Embedded file tags and user-entered provenance records are self-reported and unverified unless cryptographically attested externally.',
      'Reference similarity scores reflect coarse spectral-band energy distributions and summary statistics, not musical composition or copyright similarity.',
      ...(payload.additionalLimitations.trim() ? [payload.additionalLimitations.trim()] : []),
    ],
  };

  return JSON.stringify(reportObj, null, 2);
}

export function buildMarkdownReport(payload: AnalysisReportPayload): string {
  const { track, regionMeasurement, detectorResult, provenanceInput, references, annotations } = payload;
  const s = track.summary;

  const lines: string[] = [
    '# Attribution Lab — Evidence & Inspection Report',
    '',
    `Generated: ${payload.generatedAt}`,
    `Assessment Summary: ${payload.neutralConclusion}`,
    '',
    '> **Important Epistemic Notice:** Acoustic measurements, metadata records, reference comparisons, and detector outputs are kept strictly separate. This report does not establish generator identity, training-data inclusion, copyright ownership, or human authorship without independent supporting evidence.',
    '',
    '## 1. File Details',
    `- **File Name:** ${track.fileName}`,
    `- **Size:** ${(track.fileSizeBytes / 1024).toFixed(1)} KB (${track.fileSizeBytes} bytes)`,
    `- **Declared Type:** ${track.mimeType || 'Unknown'}`,
    `- **Container Format:** ${track.containerMetadata.containerType}`,
    `- **Sample Type:** ${track.isSynthesizedSample ? 'In-browser calibration sample' : track.sourceUrl ? 'Remote URL scan' : 'User-supplied audio file'}`,
    ...(track.sourceUrl ? [`- **Source URL:** ${track.sourceUrl}`] : []),
    ...(track.sourcePlatform && track.sourcePlatform !== 'direct'
      ? [`- **Source Platform:** ${track.sourcePlatform}`]
      : []),
    ...(track.sourceTitle ? [`- **Platform Title:** ${track.sourceTitle}`] : []),
    ...(track.sourceUploader ? [`- **Platform Uploader:** ${track.sourceUploader}`] : []),
    `- **C2PA / JUMBF Marker Detected:** ${track.containerMetadata.c2paMarkerFound ? 'Signature bytes present (not cryptographically verified locally)' : 'None detected'}`,
    '',
    '## 2. Analysis Methods',
    '- **Local Acoustic DSP:** Browser-side Web Audio PCM decoding, 2048-point Hann-windowed STFT, RMS & peak dBFS, clipping run detection, spectral centroid, spectral flatness, and 4-band spectral energy distribution.',
    `- **AI-Generation Detection:** ${
      detectorResult
        ? detectorResult.isDemo
          ? 'DEMO MODE ONLY (sample fixture for interface preview; not real detection)'
          : `Connected detector — ${detectorResult.provider} (model: ${detectorResult.modelVersion}, destination: ${detectorResult.destinationHost})`
        : 'AI detector not connected.'
    }`,
    `- **Reference Comparison:** ${references.length} reference file(s) compared using computed acoustic summary features.`,
    '',
    '## 3. Measured Acoustic Results (Full Track)',
    `- **Duration:** ${formatTimestamp(s.durationSec)} (${s.durationSec.toFixed(2)} s)`,
    `- **Sample Rate / Channels:** ${s.sampleRate} Hz / ${s.numberOfChannels} ch`,
    `- **RMS Amplitude:** ${s.rmsDbfs.toFixed(2)} dBFS`,
    `- **Peak Level:** ${s.peakDbfs.toFixed(2)} dBFS`,
    `- **Crest Factor:** ${s.crestFactorDb.toFixed(2)} dB`,
    `- **Clipping:** ${s.clippedSamples} clipped sample(s) across ${s.clippingEvents} contiguous event(s)`,
    `- **Spectral Centroid (Mean):** ${s.centroidMeanHz.toFixed(1)} Hz`,
    `- **Spectral Flatness (Mean):** ${s.flatnessMean.toFixed(4)}`,
    `- **Frequency Energy Distribution:** Sub/Bass (20–250 Hz): ${s.bandEnergies.subBassPct.toFixed(1)}% | Low-Mid (250–2k Hz): ${s.bandEnergies.lowMidPct.toFixed(1)}% | High-Mid (2k–6k Hz): ${s.bandEnergies.highMidPct.toFixed(1)}% | Air (6k–20k Hz): ${s.bandEnergies.airBrilliancePct.toFixed(1)}%`,
    '',
    '## 4. AI-Generation Detector Findings',
  ];

  if (!detectorResult) {
    lines.push('- AI detector not connected. No model inference was performed.');
  } else {
    if (detectorResult.isDemo) {
      lines.push('- **WARNING: DEMO MODE FIXTURE — NOT REAL ANALYSIS.**');
    }
    lines.push(`- **Provider:** ${detectorResult.provider}`);
    lines.push(`- **Model Version:** ${detectorResult.modelVersion}`);
    lines.push(`- **Score Type:** ${detectorResult.scoreType === 'calibrated_probability' ? 'Calibrated Probability' : 'Uncalibrated Score'}`);
    lines.push(`- **Analysis Timestamp:** ${detectorResult.analyzedAt}`);
    lines.push(`- **Summary:** ${detectorResult.summaryLabel}`);
    lines.push(`- **Known Limitations:** ${detectorResult.limitations.join(' ')}`);
    lines.push('- **Raw Model Output:**');
    lines.push('```json');
    lines.push(JSON.stringify(detectorResult.rawOutput, null, 2));
    lines.push('```');
  }

  lines.push('', '## 5. Provenance & Embedded Metadata');
  lines.push('- **Verification Status:** Provenance information was supplied by the user or embedded in mutable container tags and has not been independently verified.');
  const tagEntries = Object.entries(track.containerMetadata.tags);
  if (tagEntries.length > 0) {
    for (const [k, v] of tagEntries) {
      lines.push(`- **Tag (${k}):** ${v}`);
    }
  } else {
    lines.push('- No embedded ID3v2/RIFF INFO tags detected.');
  }
  lines.push(`- **User Claimed Origin:** ${provenanceInput.claimedOrigin}`);
  if (provenanceInput.creatorOrSubmitter) lines.push(`- **Submitter / Creator Record:** ${provenanceInput.creatorOrSubmitter}`);
  if (provenanceInput.productionTools) lines.push(`- **Production Tools / DAW:** ${provenanceInput.productionTools}`);
  if (provenanceInput.generationModelOrPrompt) lines.push(`- **Generation Record / Notes:** ${provenanceInput.generationModelOrPrompt}`);
  if (provenanceInput.sessionNotes) lines.push(`- **Session Log:** ${provenanceInput.sessionNotes}`);

  lines.push('', '## 6. Selected Timeline Region Observation');
  if (regionMeasurement) {
    lines.push(
      `- **Selected Window:** ${formatTimestamp(regionMeasurement.startSec)} – ${formatTimestamp(regionMeasurement.endSec)} (${(regionMeasurement.endSec - regionMeasurement.startSec).toFixed(2)} s)`
    );
    lines.push(`- **Region RMS / Peak:** ${regionMeasurement.rmsDbfs.toFixed(2)} dBFS / ${regionMeasurement.peakDbfs.toFixed(2)} dBFS`);
    lines.push(`- **Region Clipped Samples:** ${regionMeasurement.clippedSamples}`);
    lines.push(`- **Region Spectral Centroid / Flatness:** ${regionMeasurement.centroidMeanHz.toFixed(1)} Hz / ${regionMeasurement.flatnessMean.toFixed(4)}`);
  } else {
    lines.push('- No specific timeline sub-region was isolated.');
  }

  lines.push('', '## 7. Reference Comparisons');
  if (references.length === 0) {
    lines.push('- No reference tracks were loaded for comparison.');
  } else {
    for (const ref of references) {
      const cmp: FeatureComparisonResult = computeFeatureComparison(s, ref.summary);
      lines.push(
        `- **${ref.fileName}:** 4-band cosine similarity ${(cmp.bandEnergyCosineSimilarity * 100).toFixed(1)}% | Centroid delta ${cmp.centroidDeltaHz >= 0 ? '+' : ''}${cmp.centroidDeltaHz.toFixed(1)} Hz | RMS delta ${cmp.rmsDeltaDb >= 0 ? '+' : ''}${cmp.rmsDeltaDb.toFixed(2)} dB`
      );
    }
    lines.push('- *Limitation:* Feature similarity reflects shared acoustic energy characteristics only and does not establish copying, training inclusion, or ownership.');
  }

  lines.push('', '## 8. Human Review Annotations');
  if (annotations.length === 0) {
    lines.push('- No timeline annotations recorded.');
  } else {
    for (const ann of annotations) {
      lines.push(
        `- **[${formatTimestamp(ann.startSec)} – ${formatTimestamp(ann.endSec)}] (${ann.category}):** ${ann.note}`
      );
    }
  }

  lines.push('', '## 9. Limitations & Unresolved Questions');
  lines.push('- Acoustic signal characteristics cannot reliably identify an AI generator, training dataset, or human authorship.');
  lines.push('- Absence of a connected detector or presence of unverified metadata leaves attribution open.');
  if (payload.additionalLimitations.trim()) {
    lines.push(`- **Investigator Notes / Open Questions:** ${payload.additionalLimitations.trim()}`);
  }

  return lines.join('\n');
}
