import type { ParsedContainerMetadata } from '../types/analysis';

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.length, offset + length);
  let out = '';
  for (let i = offset; i < end; i++) {
    const code = bytes[i];
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out.trim();
}

function decodeId3Text(frameBytes: Uint8Array): string {
  if (frameBytes.length <= 1) return '';
  const encoding = frameBytes[0];
  const payload = frameBytes.subarray(1);

  try {
    if (encoding === 0) {
      // ISO-8859-1
      return new TextDecoder('iso-8859-1').decode(payload).replace(/\0/g, '').trim();
    }
    if (encoding === 1) {
      // UTF-16 with BOM
      return new TextDecoder('utf-16').decode(payload).replace(/\0/g, '').trim();
    }
    if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(payload).replace(/\0/g, '').trim();
    }
    return new TextDecoder('utf-8').decode(payload).replace(/\0/g, '').trim();
  } catch {
    return readAscii(payload, 0, payload.length);
  }
}

function containsMarkerAscii(bytes: Uint8Array, marker: string): boolean {
  const limit = Math.min(bytes.length, 512 * 1024); // inspect first 512 KB for container provenance markers
  const mLen = marker.length;
  for (let i = 0; i <= limit - mLen; i++) {
    let matched = true;
    for (let j = 0; j < mLen; j++) {
      if (bytes[i + j] !== marker.charCodeAt(j)) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

const ID3_FRAME_LABELS: Record<string, string> = {
  TIT2: 'Title',
  TPE1: 'Artist',
  TALB: 'Album',
  TSSE: 'Encoding Software',
  TENC: 'Encoded By',
  TCON: 'Genre',
  TYER: 'Year',
  TDRC: 'Recording Time',
  TCOP: 'Copyright Notice',
};

const RIFF_INFO_LABELS: Record<string, string> = {
  INAM: 'Title',
  IART: 'Artist',
  ISFT: 'Software',
  ICRD: 'Creation Date',
  ICOP: 'Copyright Notice',
  ICMT: 'Comments',
  IGNR: 'Genre',
};

export function parseAudioContainerMetadata(
  buffer: ArrayBuffer,
  mimeType: string,
  fileName: string
): ParsedContainerMetadata {
  const bytes = new Uint8Array(buffer);
  const tags: Record<string, string> = {};
  const parserNotes: string[] = [];
  let containerType = 'Unknown / Raw Stream';
  let softwareTag: string | null = null;

  const c2paMarkerFound =
    containsMarkerAscii(bytes, 'c2pa') || containsMarkerAscii(bytes, 'jumb');

  if (c2paMarkerFound) {
    parserNotes.push(
      'Container contains a JUMBF/C2PA signature sequence. Cryptographic signature verification requires a dedicated C2PA validator.'
    );
  }

  // 1. Check ID3v2 header ("ID3")
  if (bytes.length >= 10 && readAscii(bytes, 0, 3) === 'ID3') {
    containerType = 'MP3 / ID3v2 Container';
    const majorVer = bytes[3];
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    const tagEnd = Math.min(bytes.length, 10 + tagSize);

    if (majorVer === 3 || majorVer === 4) {
      let pos = 10;
      while (pos + 10 <= tagEnd) {
        const frameId = readAscii(bytes, pos, 4);
        if (!frameId || frameId.length < 4) break;

        let frameSize = 0;
        if (majorVer === 4) {
          frameSize =
            ((bytes[pos + 4] & 0x7f) << 21) |
            ((bytes[pos + 5] & 0x7f) << 14) |
            ((bytes[pos + 6] & 0x7f) << 7) |
            (bytes[pos + 7] & 0x7f);
        } else {
          frameSize =
            (bytes[pos + 4] << 24) |
            (bytes[pos + 5] << 16) |
            (bytes[pos + 6] << 8) |
            bytes[pos + 7];
        }

        if (frameSize <= 0 || pos + 10 + frameSize > tagEnd) break;
        const label = ID3_FRAME_LABELS[frameId];
        if (label) {
          const val = decodeId3Text(bytes.subarray(pos + 10, pos + 10 + frameSize));
          if (val) {
            tags[label] = val;
            if (frameId === 'TSSE' || frameId === 'TENC') {
              softwareTag = val;
            }
          }
        }
        pos += 10 + frameSize;
      }
    } else {
      parserNotes.push(`Detected ID3v2.${majorVer}; only v2.3/v2.4 text frames are parsed locally.`);
    }
  }
  // 2. Check RIFF / WAVE header
  else if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WAVE'
  ) {
    containerType = 'RIFF / WAVE PCM';
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pos = 12;
    while (pos + 8 <= bytes.length) {
      const chunkId = readAscii(bytes, pos, 4);
      const chunkSize = view.getUint32(pos + 4, true);
      const dataStart = pos + 8;
      const nextPos = dataStart + chunkSize + (chunkSize % 2);

      if (chunkId === 'bext') {
        parserNotes.push('Broadcast Wave (BEXT) metadata chunk detected.');
      }

      if (chunkId === 'LIST' && dataStart + 4 <= bytes.length && readAscii(bytes, dataStart, 4) === 'INFO') {
        let subPos = dataStart + 4;
        const listEnd = Math.min(bytes.length, dataStart + chunkSize);
        while (subPos + 8 <= listEnd) {
          const subId = readAscii(bytes, subPos, 4);
          const subSize = view.getUint32(subPos + 4, true);
          if (subSize <= 0 || subPos + 8 + subSize > listEnd) break;
          const label = RIFF_INFO_LABELS[subId];
          if (label) {
            const val = new TextDecoder('utf-8')
              .decode(bytes.subarray(subPos + 8, subPos + 8 + subSize))
              .replace(/\0/g, '')
              .trim();
            if (val) {
              tags[label] = val;
              if (subId === 'ISFT') softwareTag = val;
            }
          }
          subPos += 8 + subSize + (subSize % 2);
        }
      }

      if (nextPos <= pos || nextPos > bytes.length) break;
      pos = nextPos;
    }
  }
  // 3. Check FLAC header
  else if (bytes.length >= 4 && readAscii(bytes, 0, 4) === 'fLaC') {
    containerType = 'FLAC Lossless';
  }
  // 4. Check OGG header
  else if (bytes.length >= 4 && readAscii(bytes, 0, 4) === 'OggS') {
    containerType = 'Ogg Container';
  }
  // 5. Check MP4 / M4A ("ftyp")
  else if (bytes.length >= 12 && readAscii(bytes, 4, 4) === 'ftyp') {
    const brand = readAscii(bytes, 8, 4);
    containerType = `ISO Base Media / MP4 (${brand || 'M4A'})`;
  } else if (mimeType) {
    containerType = mimeType;
  } else {
    const ext = fileName.split('.').pop()?.toUpperCase();
    if (ext) containerType = `${ext} Audio`;
  }

  if (Object.keys(tags).length === 0) {
    parserNotes.push(
      'No embedded ID3v2 or RIFF INFO text tags were found in the file header.'
    );
  }
  parserNotes.push(
    'Embedded container metadata is user- or software-modifiable and is not independent proof of authorship.'
  );

  return {
    containerType,
    tags,
    c2paMarkerFound,
    softwareTag,
    parserNotes,
  };
}
