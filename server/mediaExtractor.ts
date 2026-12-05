import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const MAX_MEDIA_EXTRACT_BYTES = 50 * 1024 * 1024; // 50 MB ceiling
export const MAX_MEDIA_DURATION_SEC = 20 * 60; // 20 min ceiling for safe browser PCM decode
export const MAX_COOKIES_TEXT_BYTES = 256 * 1024; // 256 KB max cookies text

const MEDIA_PLATFORM_DOMAINS = [
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'soundcloud.com',
  'snd.sc',
  'bandcamp.com',
  'vimeo.com',
  'mixcloud.com',
  'audiomack.com',
  'dailymotion.com',
  'dai.ly',
  'twitch.tv',
  'tiktok.com',
  'audius.co',
];

export interface ExtractedMediaResult {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  resolvedUrl: string;
  extractor: string;
  title: string | null;
  uploader: string | null;
}

export class MediaExtractionError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 422, code?: string) {
    super(message);
    this.name = 'MediaExtractionError';
    this.status = status;
    this.code = code;
  }
}

export function isKnownMediaPlatformUrl(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return MEDIA_PLATFORM_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
}

export function isYouTubeUrl(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return (
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube-nocookie.com')
  );
}

export function sanitizeMediaFilename(
  title: string | null | undefined,
  fallbackHost: string,
  ext = 'mp3'
): string {
  const cleaned = (title || '')
    .replace(/[/\\?%*:|"<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
  const base = cleaned || `${fallbackHost.replace(/[^a-zA-Z0-9.-]/g, '_')}-audio`;
  return `${base}.${ext}`;
}

/**
 * Normalizes either a Netscape cookies.txt file OR a raw HTTP `Cookie: k=v; ...` header
 * into valid Netscape HTTP Cookie File syntax accepted by yt-dlp `--cookies`.
 */
export function normalizeCookiesToNetscape(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new MediaExtractionError('Cookies input is empty.', 400);
  }
  if (Buffer.byteLength(trimmed, 'utf8') > MAX_COOKIES_TEXT_BYTES) {
    throw new MediaExtractionError('Cookies input exceeds 256 KB limit.', 400);
  }

  const lines = trimmed.split(/\r?\n/);
  const netscapeRows = lines.filter((line) => {
    const l = line.trim();
    if (!l || l.startsWith('#')) return false;
    return l.split('\t').length >= 7;
  });

  if (netscapeRows.length > 0) {
    const bodyLines = lines
      .map((l) => l.trimEnd())
      .filter((l) => {
        const s = l.trim();
        return s.startsWith('#') || s.split('\t').length >= 7;
      });
    if (!bodyLines.some((l) => l.includes('Netscape HTTP Cookie File'))) {
      bodyLines.unshift('# Netscape HTTP Cookie File');
    }
    return `${bodyLines.join('\n')}\n`;
  }

  // Fallback: parse raw Cookie header string (`SID=...; HSID=...; ...`)
  const stripped = trimmed.replace(/^cookie:\s*/i, '');
  const pairs = stripped
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);

  const expiry = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
  const rows: string[] = ['# Netscape HTTP Cookie File'];
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = pair.slice(0, eqIdx).trim();
    const value = pair.slice(eqIdx + 1).trim();
    if (!name || /[\r\n\t]/.test(name) || /[\r\n\t]/.test(value)) continue;
    rows.push(`.youtube.com\tTRUE\t/\tTRUE\t${expiry}\t${name}\t${value}`);
  }

  if (rows.length <= 1) {
    throw new MediaExtractionError(
      'Could not parse cookies. Export a Netscape cookies.txt file or paste a valid YouTube Cookie header.',
      400
    );
  }

  return `${rows.join('\n')}\n`;
}

export function classifyYtDlpError(
  rawStderr: string,
  url: URL
): { status: number; message: string; code?: string } {
  const text = (rawStderr || '').trim();
  const lower = text.toLowerCase();

  if (
    lower.includes('sign in to confirm') ||
    lower.includes('not a bot') ||
    lower.includes('confirm your age')
  ) {
    return {
      status: 422,
      code: 'YOUTUBE_BOT_CHECK',
      message:
        "YouTube blocked automated extraction from this server's IP address (bot verification required). You can capture playing browser tab audio (no cookies needed) or attach session cookies below.",
    };
  }

  if (lower.includes('unsupported url')) {
    return {
      status: 422,
      message:
        'No downloadable audio stream or direct audio file was found at that link. Paste a SoundCloud, YouTube, Bandcamp, Audiomack, Vimeo, or direct audio file URL (MP3, WAV, FLAC, OGG, M4A).',
    };
  }

  if (
    lower.includes('video unavailable') ||
    lower.includes('private video') ||
    lower.includes('track is private') ||
    lower.includes('http error 404') ||
    lower.includes('not found')
  ) {
    return {
      status: 404,
      message: `The requested media at ${url.hostname} is private, removed, or unavailable.`,
    };
  }

  if (lower.includes('max-filesize') || lower.includes('file is larger')) {
    return {
      status: 413,
      message: 'Extracted audio exceeds the 50 MB server fetch limit.',
    };
  }

  const firstErrorLine =
    text
      .split('\n')
      .find((line) => line.includes('ERROR:'))
      ?.replace(/^.*ERROR:\s*/, '')
      .replace(/\/tmp\/[^\s]+/g, '[temp]')
      .trim() || 'Unable to extract audio from that media URL.';

  return {
    status: 422,
    message: firstErrorLine.slice(0, 260),
  };
}

function resolveYtDlpRunner(): { command: string; prefixArgs: string[] } {
  const bundledBin = path.resolve(process.cwd(), 'server/bin/yt-dlp');
  if (fs.existsSync(bundledBin)) {
    return { command: 'python3', prefixArgs: [bundledBin] };
  }
  return { command: 'yt-dlp', prefixArgs: [] };
}

function getOptionalYtDlpEnvArgs(ephemeralCookiesPath?: string): string[] {
  const extra: string[] = [];
  if (ephemeralCookiesPath) {
    extra.push('--cookies', ephemeralCookiesPath);
  } else {
    const cookiesPath = (process.env.YT_DLP_COOKIES_PATH || '').trim();
    if (cookiesPath && fs.existsSync(cookiesPath)) {
      extra.push('--cookies', cookiesPath);
    }
  }
  const proxy = (process.env.YT_DLP_PROXY || '').trim();
  if (
    proxy &&
    (proxy.startsWith('http://') ||
      proxy.startsWith('https://') ||
      proxy.startsWith('socks5://'))
  ) {
    extra.push('--proxy', proxy);
  }
  return extra;
}

async function runYtDlp(args: string[], timeoutMs: number): Promise<string> {
  const runner = resolveYtDlpRunner();
  const { stdout } = await execFileAsync(
    runner.command,
    [...runner.prefixArgs, ...args],
    {
      shell: false,
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      env: {
        ...process.env,
        PYTHONUNBUFFERED: '1',
      },
    }
  );
  return stdout;
}

async function tryCobaltFallback(targetUrl: URL): Promise<ExtractedMediaResult | null> {
  const cobaltUrl = (process.env.COBALT_API_URL || '').trim();
  if (!cobaltUrl) return null;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const apiKey = (process.env.COBALT_API_KEY || '').trim();
  if (apiKey) {
    headers['Authorization'] = `Api-Key ${apiKey}`;
  }

  const res = await fetch(cobaltUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      url: targetUrl.toString(),
      downloadMode: 'audio',
      audioFormat: 'mp3',
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) return null;

  const payload = (await res.json()) as {
    status?: string;
    url?: string;
    filename?: string;
  };
  if (!payload?.url) return null;

  const mediaRes = await fetch(payload.url, { signal: AbortSignal.timeout(45000) });
  if (!mediaRes.ok) return null;

  const arrBuf = await mediaRes.arrayBuffer();
  if (arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_MEDIA_EXTRACT_BYTES) {
    return null;
  }

  return {
    buffer: Buffer.from(arrBuf),
    fileName: payload.filename || sanitizeMediaFilename(null, targetUrl.hostname, 'mp3'),
    contentType: mediaRes.headers.get('content-type') || 'audio/mpeg',
    resolvedUrl: targetUrl.toString(),
    extractor: isYouTubeUrl(targetUrl) ? 'Youtube (Cobalt)' : targetUrl.hostname,
    title: payload.filename?.replace(/\.[^.]+$/, '') || null,
    uploader: null,
  };
}

interface YtDlpJsonInfo {
  title?: unknown;
  uploader?: unknown;
  channel?: unknown;
  artist?: unknown;
  extractor_key?: unknown;
  extractor?: unknown;
  webpage_url?: unknown;
  duration?: unknown;
  is_live?: unknown;
  live_status?: unknown;
}

export async function extractMediaPlatformAudio(
  targetUrl: URL,
  options?: { cookiesTxt?: string }
): Promise<ExtractedMediaResult> {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'attlab-media-'));
  try {
    let ephemeralCookiesPath: string | undefined;
    if (options?.cookiesTxt && options.cookiesTxt.trim()) {
      const normalized = normalizeCookiesToNetscape(options.cookiesTxt);
      ephemeralCookiesPath = path.join(tmpDir, 'cookies.txt');
      await fs.promises.writeFile(ephemeralCookiesPath, normalized, {
        encoding: 'utf8',
        mode: 0o600,
      });
    }

    const envArgs = getOptionalYtDlpEnvArgs(ephemeralCookiesPath);
    const commonFlags = [
      '--no-playlist',
      '--no-warnings',
      '--no-call-home',
      '--socket-timeout',
      '15',
      '--js-runtimes',
      'node',
      ...envArgs,
    ];

    // Step 1: Probe metadata cleanly before downloading audio bytes
    let info: YtDlpJsonInfo = {};
    let extraClientArgs: string[] = [];
    const probeAttempts =
      isYouTubeUrl(targetUrl) && !ephemeralCookiesPath
        ? [[], ['--extractor-args', 'youtube:player_client=tv_embedded,android_vr']]
        : [[]];

    let lastProbeErr: unknown = null;
    let probeSucceeded = false;

    for (const clientArgs of probeAttempts) {
      try {
        const rawJson = await runYtDlp(
          [
            ...commonFlags,
            ...clientArgs,
            '--dump-single-json',
            '--skip-download',
            '--',
            targetUrl.toString(),
          ],
          25000
        );
        info = JSON.parse(rawJson) as YtDlpJsonInfo;
        extraClientArgs = clientArgs;
        probeSucceeded = true;
        break;
      } catch (err) {
        lastProbeErr = err;
      }
    }

    if (!probeSucceeded) {
      // Optional self-hosted Cobalt fallback if configured
      try {
        const cobaltResult = await tryCobaltFallback(targetUrl);
        if (cobaltResult) return cobaltResult;
      } catch {
        // continue to error classification
      }

      const stderr =
        typeof lastProbeErr === 'object' && lastProbeErr !== null && 'stderr' in lastProbeErr
          ? String((lastProbeErr as { stderr?: unknown }).stderr || '')
          : lastProbeErr instanceof Error
            ? lastProbeErr.message
            : '';
      const classified = classifyYtDlpError(stderr, targetUrl);
      throw new MediaExtractionError(classified.message, classified.status, classified.code);
    }

    if (info.is_live === true || info.live_status === 'is_live') {
      throw new MediaExtractionError(
        'Live streams cannot be scanned. Wait until the broadcast ends or upload a recorded audio clip.',
        422
      );
    }

    if (
      typeof info.duration === 'number' &&
      Number.isFinite(info.duration) &&
      info.duration > MAX_MEDIA_DURATION_SEC
    ) {
      const mins = Math.round(info.duration / 60);
      throw new MediaExtractionError(
        `Track duration (${mins} minutes) exceeds the 20-minute URL scan limit to keep browser PCM decoding reliable.`,
        413
      );
    }

    // Step 2: Download & extract audio into isolated temp directory
    const outTemplate = path.join(tmpDir, 'track.%(ext)s');
    try {
      await runYtDlp(
        [
          ...commonFlags,
          ...extraClientArgs,
          '--max-filesize',
          '50M',
          '-f',
          'bestaudio/best',
          '-x',
          '--audio-format',
          'mp3',
          '--audio-quality',
          '2',
          '--add-metadata',
          '-o',
          outTemplate,
          '--',
          targetUrl.toString(),
        ],
        75000
      );
    } catch (err) {
      const stderr =
        typeof err === 'object' && err !== null && 'stderr' in err
          ? String((err as { stderr?: unknown }).stderr || '')
          : err instanceof Error
            ? err.message
            : '';
      const classified = classifyYtDlpError(stderr, targetUrl);
      throw new MediaExtractionError(classified.message, classified.status, classified.code);
    }

    const files = await fs.promises.readdir(tmpDir);
    const mp3File =
      files.find((f) => f.toLowerCase().endsWith('.mp3')) ||
      files.find(
        (f) => f !== 'cookies.txt' && !f.endsWith('.part') && !f.endsWith('.ytdl')
      );

    if (!mp3File) {
      throw new MediaExtractionError(
        'Audio extraction completed without producing a decodable audio file.',
        422
      );
    }

    const fullPath = path.join(tmpDir, mp3File);
    const stat = await fs.promises.stat(fullPath);
    if (stat.size === 0) {
      throw new MediaExtractionError('Extracted audio file was empty (0 bytes).', 422);
    }
    if (stat.size > MAX_MEDIA_EXTRACT_BYTES) {
      throw new MediaExtractionError(
        `Extracted audio (${(stat.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 50 MB limit.`,
        413
      );
    }

    const buffer = await fs.promises.readFile(fullPath);
    const ext = path.extname(mp3File).replace(/^\./, '').toLowerCase() || 'mp3';
    const title = typeof info.title === 'string' && info.title.trim() ? info.title.trim() : null;
    const uploader =
      (typeof info.uploader === 'string' && info.uploader.trim()) ||
      (typeof info.channel === 'string' && info.channel.trim()) ||
      (typeof info.artist === 'string' && info.artist.trim()) ||
      null;
    const extractor =
      (typeof info.extractor_key === 'string' && info.extractor_key.trim()) ||
      (typeof info.extractor === 'string' && info.extractor.trim()) ||
      targetUrl.hostname;
    const resolvedUrl =
      typeof info.webpage_url === 'string' && info.webpage_url.startsWith('http')
        ? info.webpage_url
        : targetUrl.toString();

    return {
      buffer,
      fileName: sanitizeMediaFilename(title, targetUrl.hostname, ext),
      contentType: ext === 'mp3' ? 'audio/mpeg' : `audio/${ext}`,
      resolvedUrl,
      extractor,
      title,
      uploader,
    };
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {
      // ignore temp cleanup failure
    });
  }
}
