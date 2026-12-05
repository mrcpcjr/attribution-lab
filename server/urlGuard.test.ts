import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveFilenameFromUrlAndHeader,
  isPrivateOrReservedIp,
  validatePublicHttpUrl,
} from './urlGuard';

test('isPrivateOrReservedIp blocks loopback, link-local, metadata, and private ranges', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('fc00::1'), true);
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);

  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);
  assert.equal(isPrivateOrReservedIp('2606:4700:4700::1111'), false);
});

test('validatePublicHttpUrl rejects non-http protocols, credentials, localhost, and private IPs', () => {
  assert.throws(() => validatePublicHttpUrl(''), /Enter an http/);
  assert.throws(() => validatePublicHttpUrl('file:///etc/passwd'), /Only http/);
  assert.throws(() => validatePublicHttpUrl('javascript:alert(1)'), /Only http/);
  assert.throws(() => validatePublicHttpUrl('https://user:pass@example.com/a.mp3'), /credentials/);
  assert.throws(() => validatePublicHttpUrl('http://localhost:3000/test.wav'), /Local or internal/);
  assert.throws(() => validatePublicHttpUrl('http://127.0.0.1/test.wav'), /Private or reserved/);
  assert.throws(() => validatePublicHttpUrl('http://169.254.169.254/latest/meta-data/'), /Private or reserved/);

  const valid = validatePublicHttpUrl('https://cdn.example.org/tracks/demo.wav');
  assert.equal(valid.hostname, 'cdn.example.org');
});

test('deriveFilenameFromUrlAndHeader extracts filenames cleanly', () => {
  const u1 = new URL('https://cdn.example.org/audio/sample%20mix.flac');
  assert.equal(
    deriveFilenameFromUrlAndHeader(u1, null, 'audio/flac'),
    'sample mix.flac'
  );

  const u2 = new URL('https://cdn.example.org/download?id=123');
  assert.equal(
    deriveFilenameFromUrlAndHeader(
      u2,
      'attachment; filename="stem-take-02.wav"',
      'audio/wav'
    ),
    'stem-take-02.wav'
  );
});
