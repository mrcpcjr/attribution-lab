import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioWaveform,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Link2,
  Loader2,
  MonitorSpeaker,
  Upload,
} from 'lucide-react';
import { ACCEPTED_AUDIO_EXTENSIONS } from '../audio/decoder';

interface UploadWorkspaceProps {
  isLoading: boolean;
  errorMessage: string | null;
  errorCode: string | null;
  sessionCookies: string;
  onChangeSessionCookies: (val: string) => void;
  onSelectFile: (file: File) => void;
  onScanUrl: (url: string, cookiesOverride?: string) => void;
  onLoadSampleAudio: () => void;
  onOpenCaptureModal: (prefillUrl?: string) => void;
  onDismissError: () => void;
}

export const UploadWorkspace: React.FC<UploadWorkspaceProps> = ({
  isLoading,
  errorMessage,
  errorCode,
  sessionCookies,
  onChangeSessionCookies,
  onSelectFile,
  onScanUrl,
  onLoadSampleAudio,
  onOpenCaptureModal,
  onDismissError,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cookiesFileRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [showBypassOptions, setShowBypassOptions] = useState(false);

  useEffect(() => {
    if (errorCode === 'YOUTUBE_BOT_CHECK') {
      setShowBypassOptions(true);
    }
  }, [errorCode]);

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkUrl.trim() || isLoading) return;
    onScanUrl(linkUrl.trim());
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onSelectFile(files[0]);
  };

  const handleCookiesFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const text = await files[0].text();
    onChangeSessionCookies(text);
  };

  return (
    <section
      aria-label="Audio upload"
      className="mx-auto max-w-4xl py-10 px-6"
    >
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-100 text-balance">
          Audio Evidence &amp; Provenance Workspace
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-300">
          Inspect signal properties, embedded container metadata, reference audio comparisons,
          and optional external detector outputs without collapsing uncertainty into a single score.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-6 space-y-3 rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-200"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <div>
                <p className="font-medium text-rose-100">Unable to load audio file</p>
                <p className="mt-0.5 text-rose-200/90">{errorMessage}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              className="text-xs font-medium text-rose-300 hover:text-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>

          {errorCode === 'YOUTUBE_BOT_CHECK' && (
            <div className="flex flex-wrap items-center gap-2 border-t border-rose-500/25 pt-2.5 text-xs">
              <button
                type="button"
                onClick={() => onOpenCaptureModal(linkUrl.trim())}
                className="inline-flex items-center gap-1.5 rounded bg-cyan-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-cyan-400 cursor-pointer"
              >
                <MonitorSpeaker className="h-3.5 w-3.5" aria-hidden="true" />
                Capture Playing Tab Audio (No Cookies)
              </button>
              <button
                type="button"
                onClick={() => setShowBypassOptions(true)}
                className="inline-flex items-center gap-1.5 rounded border border-slate-600 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Attach Session Cookies Below
              </button>
            </div>
          )}
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`rounded-lg border p-10 transition-colors ${
          isDragging
            ? 'border-cyan-400 bg-cyan-950/20'
            : 'border-slate-800 bg-[#0D111A]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_AUDIO_EXTENSIONS.join(',')}
          className="sr-only"
          aria-label="Upload audio file"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-cyan-400">
            {isLoading ? (
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
            ) : (
              <AudioWaveform className="h-6 w-6" aria-hidden="true" />
            )}
          </div>

          <h2 className="text-lg font-semibold text-slate-100">
            {isLoading ? 'Decoding audio and computing spectral features…' : 'Drop an audio file to inspect locally'}
          </h2>
          <p className="mt-2 max-w-lg text-sm text-slate-400">
            Audio is decoded and analyzed strictly in your browser using the Web Audio API.
            Nothing is uploaded externally unless you explicitly initiate a transfer to a connected detector.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-md bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Select Audio File
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => onOpenCaptureModal(linkUrl.trim())}
              className="inline-flex items-center gap-2 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-sm font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20 disabled:opacity-50 cursor-pointer"
            >
              <MonitorSpeaker className="h-4 w-4" aria-hidden="true" />
              Capture Tab Audio
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={onLoadSampleAudio}
              className="inline-flex items-center gap-2 rounded-md border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              Load Sample Audio
            </button>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
            <span>Supported: WAV · MP3 · FLAC · OGG · M4A · AAC · WebM</span>
            <span aria-hidden="true">·</span>
            <span>Max local file: 100 MB</span>
          </div>

          {/* Scan by Audio URL */}
          <div className="mt-7 w-full max-w-xl border-t border-slate-800/90 pt-6">
            <form onSubmit={handleUrlSubmit} className="space-y-2.5 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="upload-audio-url"
                  className="block text-xs font-medium text-slate-300"
                >
                  Or paste a YouTube, SoundCloud, Bandcamp, or direct audio link to scan
                </label>
                <button
                  type="button"
                  onClick={() => setShowBypassOptions((s) => !s)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  <KeyRound className="h-3 w-3" aria-hidden="true" />
                  YouTube Bot-Check Options
                  {showBypassOptions ? (
                    <ChevronUp className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Link2
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    id="upload-audio-url"
                    type="url"
                    value={linkUrl}
                    disabled={isLoading}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://soundcloud.com/... or https://youtube.com/watch?v=..."
                    aria-label="Audio link URL"
                    className="w-full rounded-md border border-slate-700 bg-[#090D16] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none disabled:opacity-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLoading || !linkUrl.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-cyan-500/50 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Scan Audio Link
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Supports YouTube, SoundCloud, Bandcamp, Vimeo, and direct WAV/MP3/FLAC/OGG/M4A links (up to 50 MB / 20 min) via local server audio extraction, then decodes and analyzes locally in your browser.
              </p>
            </form>

            {showBypassOptions && (
              <div className="mt-4 space-y-3 rounded-lg border border-slate-800 bg-[#090D16] p-4 text-left text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div>
                    <p className="font-medium text-slate-100">
                      Workarounds When YouTube Blocks Datacenter IPs
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Choose either live browser tab capture (no cookies required) or ephemeral session cookies.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => onOpenCaptureModal(linkUrl.trim())}
                    className="inline-flex items-center gap-1.5 rounded bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MonitorSpeaker className="h-3.5 w-3.5" aria-hidden="true" />
                    Capture Tab Audio
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-200">
                      Ephemeral YouTube Session Cookies (`cookies.txt` or `Cookie:` header)
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        ref={cookiesFileRef}
                        type="file"
                        accept=".txt,text/plain"
                        className="sr-only"
                        aria-label="Upload cookies.txt file"
                        onChange={(e) => {
                          void handleCookiesFile(e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => cookiesFileRef.current?.click()}
                        className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer"
                      >
                        Upload cookies.txt
                      </button>
                      {sessionCookies && (
                        <button
                          type="button"
                          onClick={() => onChangeSessionCookies('')}
                          className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <textarea
                    rows={3}
                    value={sessionCookies}
                    disabled={isLoading}
                    onChange={(e) => onChangeSessionCookies(e.target.value)}
                    placeholder="# Netscape HTTP Cookie File ... OR paste raw YouTube Cookie header (SID=...; HSID=...; ...)"
                    aria-label="YouTube session cookies"
                    className="w-full rounded border border-slate-700 bg-[#0D111A] px-3 py-2 font-mono text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Kept in page memory only; sent once for extraction and deleted immediately from server temp storage.
                    </span>
                    {linkUrl.trim() && sessionCookies.trim() && (
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => onScanUrl(linkUrl.trim(), sessionCookies)}
                        className="rounded bg-violet-500/20 border border-violet-400/50 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/30 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Retry Scan with Cookies
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-6 border-t border-slate-800/80 pt-6 md:grid-cols-3 text-sm text-slate-400">
        <div>
          <h3 className="font-medium text-slate-200">Separated Evidence</h3>
          <p className="mt-1 leading-relaxed">
            AI detection, provenance records, reference similarity, and human review remain distinct without a composite score.
          </p>
        </div>
        <div>
          <h3 className="font-medium text-slate-200">Local Signal DSP</h3>
          <p className="mt-1 leading-relaxed">
            Waveform, STFT spectrogram, clipping scans, RMS/peak dBFS, spectral centroid, and flatness run client-side.
          </p>
        </div>
        <div>
          <h3 className="font-medium text-slate-200">Explicit Uncertainty</h3>
          <p className="mt-1 leading-relaxed">
            Signal measurements and similarity metrics cannot independently establish generator identity or authorship.
          </p>
        </div>
      </div>
    </section>
  );
};
