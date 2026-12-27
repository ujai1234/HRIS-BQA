import test from 'node:test';
import assert from 'node:assert/strict';
import { getAccurateCurrentPosition } from '../src/services/geofenceService.ts';

test('GPS ignores stale or invalid fixes, retries once and stops tracking', async t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const gps = {};
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { geolocation: gps } });
  globalThis.window = { isSecureContext: true };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.navigator;
    if (previous) Object.defineProperty(globalThis, 'navigator', previous);
  });
  const fixes = [];
  const cleared = [];
  let retries = 0;
  const coords = { latitude: -6, longitude: 107, accuracy: 8 };
  gps.clearWatch = id => cleared.push(id);
  gps.watchPosition = (success, fail) => {
    success({ coords, timestamp: Date.now() - 60000 });
    success({ coords: { ...coords, latitude: NaN }, timestamp: Date.now() });
    fail({ code: 2 });
    fail({ code: 2 });
    return 7;
  };
  gps.getCurrentPosition = success => {
    retries++;
    queueMicrotask(() => success({ coords, timestamp: Date.now() }));
  };
  assert.equal(await getAccurateCurrentPosition({ onProgress: fix => fixes.push(fix) }), coords);
  assert.deepEqual(fixes, [coords]);
  gps.watchPosition = (_, fail) => { fail({ code: 1 }); return 8; };
  await assert.rejects(getAccurateCurrentPosition(), { code: 1 });
  assert.equal(retries, 1);
  assert.deepEqual(cleared, [7, 8]);
});
