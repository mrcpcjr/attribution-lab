import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  deriveFilenameFromUrlAndHeader,
  resolveAndAssertPublicHost,
  validatePublicHttpUrl,
} from './server/urlGuard.ts';
import {
  extractMediaPlatformAudio,
  isKnownMediaPlatformUrl,
  MediaExtractionError,
} from './server/mediaExtractor.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_DETECTOR_BYTES = 25 * 1024 * 1024; // 25 MB limit for server proxy forwarding
const MAX_REMOTE_AUDIO_BYTES = 50 * 1024 * 1024; // 50 MB limit for remote URL downloads

interface DetectorStatusResponse {
  connected: boolean;
  provider: string | null;
  modelVersion: string | null;
  destinationHost: string | null;
  supportedFormats: string[];
  limitations: string[];
  scoreType: 'calibrated_probability' | 'uncalibrated_score' | null;
}

function getDetectorConfig() {
  const rawUrl = (process.env.DETECTOR_API_URL || '').trim();
  if (!rawUrl) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const rawFormats = (process.env.DETECTOR_SUPPORTED_FORMATS || 'audio/wav,audio/mpeg,audio/flac,audio/ogg')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const rawLimitations = (
      process.env.DETECTOR_LIMITATIONS ||
      'Model scores reflect statistical patterns in training data and can be affected by compression, EQ, reverb, or stem mixing.'
    )
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const scoreType: 'calibrated_probability' | 'uncalibrated_score' =
      process.env.DETECTOR_SCORE_TYPE === 'calibrated_probability'
        ? 'calibrated_probability'
        : 'uncalibrated_score';

    return {
      url: parsed.toString(),
      destinationHost: parsed.origin,
      apiKey: process.env.DETECTOR_API_KEY || '',
      provider: process.env.DETECTOR_PROVIDER_NAME || parsed.hostname,
      modelVersion: process.env.DETECTOR_MODEL_VERSION || 'unspecified',
      supportedFormats: rawFormats,
      limitations: rawLimitations,
      scoreType,
    };
  } catch {
    return null;
  }
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '36mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/detector/status', (_req, res) => {
    const cfg = getDetectorConfig();
    if (!cfg) {
      const payload: DetectorStatusResponse = {
        connected: false,
        provider: null,
        modelVersion: null,
        destinationHost: null,
        supportedFormats: [],
        limitations: [],
        scoreType: null,
      };
      res.json(payload);
      return;
    }

    const payload: DetectorStatusResponse = {
      connected: true,
      provider: cfg.provider,
      modelVersion: cfg.modelVersion,
      destinationHost: cfg.destinationHost,
      supportedFormats: cfg.supportedFormats,
      limitations: cfg.limitations,
      scoreType: cfg.scoreType,
    };
    res.json(payload);
  });

  app.post('/api/detector/analyze', async (req, res) => {
    const cfg = getDetectorConfig();
    if (!cfg) {
      res.status(503).json({
        error: 'AI detector not connected. No external detector service is configured on the server.',
      });
      return;
    }

    const body = req.body as {
      userInitiated?: unknown;
      fileName?: unknown;
      mimeType?: unknown;
      audioBase64?: unknown;
    };

    if (body?.userInitiated !== true) {
      res.status(400).json({
        error: 'External analysis requires explicit user initiation before transferring audio.',
      });
      return;
    }

    if (typeof body.audioBase64 !== 'string' || body.audioBase64.length === 0) {
      res.status(400).json({ error: 'Missing encoded audio payload.' });
      return;
    }

    const audioBuffer = Buffer.from(body.audioBase64, 'base64');
    if (audioBuffer.byteLength === 0 || audioBuffer.byteLength > MAX_DETECTOR_BYTES) {
      res.status(413).json({
        error: `Audio payload exceeds the ${Math.round(MAX_DETECTOR_BYTES / (1024 * 1024))} MB transfer limit.`,
      });
      return;
    }

    const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 200) : 'audio-sample';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.slice(0, 100) : 'application/octet-stream';

    try {
      const form = new FormData();
      const blob = new Blob([audioBuffer], { type: mimeType });
      form.append('file', blob, fileName);

      const headers: Record<string, string> = {};
      if (cfg.apiKey) {
        headers['Authorization'] = `Bearer ${cfg.apiKey}`;
      }

      const upstreamRes = await fetch(cfg.url, {
        method: 'POST',
        headers,
        body: form,
        signal: AbortSignal.timeout(45000),
      });

      const rawText = await upstreamRes.text();
      let parsedBody: unknown = rawText;
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        // Preserve raw text output when detector responds with non-JSON
      }

      if (!upstreamRes.ok) {
        res.status(502).json({
          error: `Connected detector returned HTTP ${upstreamRes.status}.`,
          rawOutput: parsedBody,
        });
        return;
      }

      res.json({
        provider: cfg.provider,
        modelVersion: cfg.modelVersion,
        destinationHost: cfg.destinationHost,
        supportedFormats: cfg.supportedFormats,
        limitations: cfg.limitations,
        scoreType: cfg.scoreType,
        analyzedAt: new Date().toISOString(),
        rawOutput: parsedBody,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'External detector request failed.';
      res.status(502).json({
        error: `Failed to reach connected detector (${cfg.destinationHost}): ${message}`,
      });
    }
  });

  app.post('/api/audio/fetch-url', async (req, res) => {
    const body = req.body as { url?: unknown; cookiesTxt?: unknown } | undefined;
    const rawUrl = body?.url;
    const cookiesTxt = typeof body?.cookiesTxt === 'string' ? body.cookiesTxt : undefined;
    if (typeof rawUrl !== 'string') {
      res.status(400).json({ error: 'Provide an audio URL string.' });
      return;
    }

    let currentUrl: URL;
    try {
      currentUrl = validatePublicHttpUrl(rawUrl);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid audio URL.',
      });
      return;
    }

    const sendExtractedMedia = (extracted: {
      buffer: Buffer;
      fileName: string;
      contentType: string;
      resolvedUrl: string;
      extractor: string;
      title: string | null;
      uploader: string | null;
    }) => {
      res.setHeader('Content-Type', extracted.contentType || 'audio/mpeg');
      res.setHeader('X-Audio-Filename', encodeURIComponent(extracted.fileName));
      res.setHeader('X-Audio-Content-Type', extracted.contentType || 'audio/mpeg');
      res.setHeader('X-Resolved-Url', encodeURIComponent(extracted.resolvedUrl));
      res.setHeader('X-Audio-Extractor', encodeURIComponent(extracted.extractor));
      if (extracted.title) {
        res.setHeader('X-Audio-Title', encodeURIComponent(extracted.title));
      }
      if (extracted.uploader) {
        res.setHeader('X-Audio-Uploader', encodeURIComponent(extracted.uploader));
      }
      res.send(extracted.buffer);
    };

    try {
      await resolveAndAssertPublicHost(currentUrl.hostname);

      if (isKnownMediaPlatformUrl(currentUrl)) {
        const extracted = await extractMediaPlatformAudio(currentUrl, { cookiesTxt });
        sendExtractedMedia(extracted);
        return;
      }

      let upstreamRes: Response | null = null;
      let hops = 0;
      const maxHops = 4;

      while (hops <= maxHops) {
        await resolveAndAssertPublicHost(currentUrl.hostname);
        const attempt = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          headers: {
            Accept: 'audio/*, application/octet-stream;q=0.9, */*;q=0.5',
            'User-Agent': 'AttributionLab/1.0',
          },
          signal: AbortSignal.timeout(25000),
        });

        if (
          attempt.status >= 300 &&
          attempt.status < 400 &&
          attempt.headers.get('location')
        ) {
          const nextLoc = attempt.headers.get('location')!;
          currentUrl = validatePublicHttpUrl(new URL(nextLoc, currentUrl).toString());
          if (isKnownMediaPlatformUrl(currentUrl)) {
            await resolveAndAssertPublicHost(currentUrl.hostname);
            const extracted = await extractMediaPlatformAudio(currentUrl, { cookiesTxt });
            sendExtractedMedia(extracted);
            return;
          }
          hops++;
          continue;
        }

        upstreamRes = attempt;
        break;
      }

      if (!upstreamRes) {
        res.status(400).json({ error: 'Too many redirects while fetching audio URL.' });
        return;
      }

      if (!upstreamRes.ok) {
        res.status(502).json({
          error: `Remote server returned HTTP ${upstreamRes.status} for that link.`,
        });
        return;
      }

      const contentType = (upstreamRes.headers.get('content-type') || 'application/octet-stream')
        .split(';')[0]
        .trim()
        .toLowerCase();

      if (
        contentType.startsWith('text/html') ||
        contentType === 'application/xhtml+xml'
      ) {
        // Attempt media extraction on HTML pages (e.g. custom Bandcamp domains or embedded audio pages)
        const extracted = await extractMediaPlatformAudio(currentUrl, { cookiesTxt });
        sendExtractedMedia(extracted);
        return;
      }

      if (
        contentType === 'application/json' ||
        contentType.startsWith('text/plain')
      ) {
        res.status(422).json({
          error:
            'That link returned JSON or plain text instead of an audio stream or media page.',
        });
        return;
      }

      const contentLenHeader = upstreamRes.headers.get('content-length');
      if (contentLenHeader) {
        const declaredSize = Number(contentLenHeader);
        if (Number.isFinite(declaredSize) && declaredSize > MAX_REMOTE_AUDIO_BYTES) {
          res.status(413).json({
            error: `Remote audio file (${(declaredSize / (1024 * 1024)).toFixed(1)} MB) exceeds the 50 MB remote fetch limit.`,
          });
          return;
        }
      }

      const reader = upstreamRes.body?.getReader();
      if (!reader) {
        res.status(502).json({ error: 'Remote server returned an empty response body.' });
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_REMOTE_AUDIO_BYTES) {
            await reader.cancel();
            res.status(413).json({
              error: 'Remote audio stream exceeds the 50 MB remote fetch limit.',
            });
            return;
          }
          chunks.push(Buffer.from(value));
        }
      }

      if (totalBytes === 0) {
        res.status(422).json({ error: 'Remote link returned 0 bytes.' });
        return;
      }

      const payload = Buffer.concat(chunks, totalBytes);
      const fileName = deriveFilenameFromUrlAndHeader(
        currentUrl,
        upstreamRes.headers.get('content-disposition'),
        contentType
      );

      res.setHeader('Content-Type', contentType || 'application/octet-stream');
      res.setHeader('X-Audio-Filename', encodeURIComponent(fileName));
      res.setHeader('X-Audio-Content-Type', contentType);
      res.setHeader('X-Resolved-Url', encodeURIComponent(currentUrl.toString()));
      res.setHeader('X-Audio-Extractor', 'direct');
      res.send(payload);
    } catch (err) {
      if (err instanceof MediaExtractionError) {
        res.status(err.status).json({
          error: err.message,
          ...(err.code ? { code: err.code } : {}),
        });
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to fetch remote audio URL.';
      const status =
        message.includes('private or restricted') ||
        message.includes('Private or reserved') ||
        message.includes('Local or internal')
          ? 400
          : 502;
      res.status(status).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Attribution Lab server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start Attribution Lab server:', err);
  process.exit(1);
});
