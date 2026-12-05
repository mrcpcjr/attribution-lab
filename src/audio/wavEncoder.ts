/**
 * Encodes captured Web Audio Float32 PCM chunks into a standard 16-bit stereo RIFF/WAVE
 * buffer with optional LIST/INFO provenance tags (INAM title, ISFT software, ICMT comment).
 */
function concatFloatChunks(chunks: Float32Array[], totalSamples: number): Float32Array {
  const out = new Float32Array(totalSamples);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function sanitizeAsciiZ(input: string, maxLen = 220): string {
  const clean = input.replace(/[^\x20-\x7E]/g, '?').slice(0, maxLen);
  return `${clean}\0`;
}

export function encodePcmChunksToWavBuffer(
  leftChunks: Float32Array[],
  rightChunks: Float32Array[],
  sampleRate: number,
  meta?: {
    title?: string;
    software?: string;
    comment?: string;
  }
): ArrayBuffer {
  const totalSamples = leftChunks.reduce((acc, c) => acc + c.length, 0);
  const left = concatFloatChunks(leftChunks, totalSamples);
  const right =
    rightChunks.length === leftChunks.length
      ? concatFloatChunks(rightChunks, totalSamples)
      : left;

  const numChannels = 2;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataByteLength = totalSamples * blockAlign;

  const infoTags: Array<[string, string]> = [];
  if (meta?.title?.trim()) {
    infoTags.push(['INAM', sanitizeAsciiZ(meta.title.trim())]);
  }
  infoTags.push([
    'ISFT',
    sanitizeAsciiZ(meta?.software?.trim() || 'Attribution Lab Lossless PCM Capture'),
  ]);
  if (meta?.comment?.trim()) {
    infoTags.push(['ICMT', sanitizeAsciiZ(meta.comment.trim())]);
  }

  let infoSubSize = 4; // 'INFO'
  for (const [, val] of infoTags) {
    const pad = val.length % 2;
    infoSubSize += 8 + val.length + pad;
  }
  const listChunkTotal = 8 + infoSubSize;

  const totalSize = 44 + dataByteLength + listChunkTotal;
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, totalSize - 8, true);
  writeStr(8, 'WAVE');

  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, Math.round(sampleRate), true);
  view.setUint32(28, Math.round(sampleRate) * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  writeStr(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, Math.round(l * 32767), true);
    view.setInt16(offset + 2, Math.round(r * 32767), true);
    offset += 4;
  }

  writeStr(offset, 'LIST');
  view.setUint32(offset + 4, infoSubSize, true);
  writeStr(offset + 8, 'INFO');
  offset += 12;

  for (const [tagId, val] of infoTags) {
    writeStr(offset, tagId);
    view.setUint32(offset + 4, val.length, true);
    writeStr(offset + 8, val);
    offset += 8 + val.length + (val.length % 2);
  }

  return buffer;
}
