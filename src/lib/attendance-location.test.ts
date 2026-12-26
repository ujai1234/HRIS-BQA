import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTeachingLocation } from './attendance-location';
import { validateScheduleTimeWindow } from '../utils/formatters';

const fence = { latitude: -6, longitude: 107, strictMode: true, radiusMeters: 100 };
const fix = { ...fence, accuracy: 10 };
test('KBM requires valid coordinates and a reliable fix without extending the radius', () => {
  assert.equal(checkTeachingLocation(fix, fence).error, null);
  for (const accuracy of [0, NaN, -1, Infinity, 61, undefined]) {
    assert.ok(checkTeachingLocation({ ...fix, accuracy }, fence).error);
  }
  assert.ok(checkTeachingLocation({ ...fix, longitude: 181 }, fence).error);
  const outside = { ...fix, latitude: -6.001, accuracy: 30 };
  assert.ok(checkTeachingLocation(outside, fence).error);
  assert.equal(checkTeachingLocation(outside, { ...fence, strictMode: false }).error, null);
});
test('server and browser use the same teaching window in WIB', () => {
  const session = { dayOfWeek:'Senin', startTime:'07:00', endTime:'08:00' };
  for (const [instant, allowed] of [
    ['2026-06-14T23:44Z',false], ['2026-06-14T23:45Z',true],
    ['2026-06-15T01:00Z',true], ['2026-06-15T01:01Z',false], ['2026-06-16T00:00Z',false],
  ] as const) assert.equal(validateScheduleTimeWindow(session, undefined, new Date(instant)).canClockIn, allowed);
});

test('GPS skips stale fixes, takes the most accurate fresh reading and clears the watch', async () => {
  const { getAccurateCurrentPosition } = await import('../services/geofenceService');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const geo = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
  const cleared: number[] = [];
  try {
    Object.defineProperty(globalThis, 'window', {value:{}, configurable:true});
    Object.defineProperty(navigator, 'geolocation', { configurable:true, value:{
      watchPosition(success: PositionCallback) {
        queueMicrotask(() => {
          for (const [accuracy, age] of [[4,60000],[90,0],[18,0]]) {
            success({timestamp: Date.now()-age, coords: { ...fix, accuracy }} as unknown as GeolocationPosition);
          }
        });
        return 7;
      },
      clearWatch(id: number) { cleared.push(id); },
    }});
    const position = await getAccurateCurrentPosition({timeoutMs:500});
    assert.equal(position.accuracy,18);
    assert.deepEqual(cleared,[7]);
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
    if (geo) Object.defineProperty(navigator, 'geolocation', geo);
    else Reflect.deleteProperty(navigator, 'geolocation');
  }
});
