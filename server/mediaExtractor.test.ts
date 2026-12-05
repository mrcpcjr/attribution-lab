import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyYtDlpError,
  isKnownMediaPlatformUrl,
  isYouTubeUrl,
  normalizeCookiesToNetscape,
  sanitizeMediaFilename,
} from './mediaExtractor';

test('isKnownMediaPlatformUrl and isYouTubeUrl recognize media platforms cleanly', () => {
  assert.equal(isKnownMediaPlatformUrl(new URL('https://www.youtube.com/watch?v=jNQXAC9IVRw')), true);
  assert.equal(isYouTubeUrl(new URL('https://www.youtube.com/watch?v=jNQXAC9IVRw')), true);
  assert.equal(isYouTubeUrl(new URL('https://youtu.be/jNQXAC9IVRw')), true);
  assert.equal(isYouTubeUrl(new URL('https://music.youtube.com/watch?v=abc')), true);
  assert.equal(isYouTubeUrl(new URL('https://soundcloud.com/forss/flickermood')), false);
  assert.equal(isKnownMediaPlatformUrl(new URL('https://soundcloud.com/forss/flickermood')), true);
  assert.equal(isKnownMediaPlatformUrl(new URL('https://artist.bandcamp.com/track/demo')), true);
  assert.equal(isKnownMediaPlatformUrl(new URL('https://cdn.example.com/tracks/sample.wav')), false);
});

test('sanitizeMediaFilename strips unsafe characters and preserves clean title', () => {
  assert.equal(
    sanitizeMediaFilename('Track / Demo: "Mix" <2026>', 'soundcloud.com', 'mp3'),
    'Track Demo Mix 2026.mp3'
  );
  assert.equal(
    sanitizeMediaFilename('', 'soundcloud.com', 'mp3'),
    'soundcloud.com-audio.mp3'
  );
});

test('normalizeCookiesToNetscape supports Netscape format and raw Cookie headers', () => {
  const netscape = '# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t1999999999\tSID\tabc123\n';
  assert.equal(normalizeCookiesToNetscape(netscape), netscape);

  const headerForm = 'Cookie: SID=xyz; HSID=hello123';
  const converted = normalizeCookiesToNetscape(headerForm);
  assert.ok(converted.startsWith('# Netscape HTTP Cookie File\n'));
  assert.ok(converted.includes('.youtube.com\tTRUE\t/\tTRUE\t'));
  assert.ok(converted.includes('\tSID\txyz'));
  assert.ok(converted.includes('\tHSID\thello123'));

  assert.throws(() => normalizeCookiesToNetscape('   '), /empty/);
  assert.throws(() => normalizeCookiesToNetscape('not-a-cookie'), /Could not parse/);
});

test('classifyYtDlpError returns YOUTUBE_BOT_CHECK code and clear messages', () => {
  const ytBot = classifyYtDlpError(
    "ERROR: [youtube] abc: Sign in to confirm you're not a bot.",
    new URL('https://www.youtube.com/watch?v=abc')
  );
  assert.equal(ytBot.status, 422);
  assert.equal(ytBot.code, 'YOUTUBE_BOT_CHECK');
  assert.ok(ytBot.message.includes('capture playing browser tab audio'));

  const unsupported = classifyYtDlpError(
    'ERROR: Unsupported URL: https://example.com/about',
    new URL('https://example.com/about')
  );
  assert.equal(unsupported.status, 422);
  assert.ok(unsupported.message.includes('No downloadable audio stream'));

  const tooBig = classifyYtDlpError(
    'File is larger than max-filesize (52428800 bytes).',
    new URL('https://soundcloud.com/test/big')
  );
  assert.equal(tooBig.status, 413);
});
