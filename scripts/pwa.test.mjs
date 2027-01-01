import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const asset = path => readFileSync(new URL('../public/' + path, import.meta.url));
const origin = 'https://example.org';

test('Standalone manifest includes real PNGs in both required sizes', () => {
  const manifest = JSON.parse(asset('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(i => i.sizes === size + 'x' + size);
    const png = asset(icon.src.slice(1));
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
});

test('Only same-origin page navigation receives a private offline fallback', async () => {
  const listeners = {};
  const self = { location: new URL(origin), addEventListener: (key, fn) => { listeners[key] = fn; } };
  runInNewContext(asset('sw.js').toString(), {
    self, URL, Response, fetch: async () => { throw new Error('offline'); }
  });
  function navigate(url, method = 'GET', mode = 'navigate') {
    let result;
    listeners.fetch({ request: { url, method, mode }, respondWith: value => { result = value; } });
    return result;
  }
  assert.equal(navigate(origin + '/api/profile'), undefined);
  assert.equal(navigate(origin + '/', 'POST'), undefined);
  assert.equal(navigate(origin + '/', 'GET', 'cors'), undefined);
  assert.equal(navigate('https://other.example.org/'), undefined);
  const response = await navigate(origin + '/?private=secret-value');
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(await response.text(), /secret-value|<script/i);
});
