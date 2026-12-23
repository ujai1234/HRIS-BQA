import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const script = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const origin = 'https://hris.example.invalid';

async function click(url, windowState = 'absent') {
  const handlers = new Map();
  const calls = [];
  const existingClient = {
    url: origin,
    navigate: async target => {
      calls.push(['navigate', target]);
      if (windowState === 'closed') throw new Error('Window closed');
      return existingClient;
    },
    focus: async () => calls.push(['focus']),
  };
  runInNewContext(script, { URL, self: {
    location: { origin, protocol: 'https:' },
    addEventListener: (name, handler) => handlers.set(name, handler),
    clients: {
      matchAll: async () => windowState === 'absent' ? [] : [existingClient],
      openWindow: async target => calls.push(['open', target]),
    },
  } });
  let promise;
  handlers.get('notificationclick')({
    notification: { close: () => calls.push(['close']), data: { url } },
    waitUntil: task => { promise = task; },
  });
  await promise;
  return calls;
}

test('opens a same-origin notification in a new app tab', async () => {
  assert.deepEqual(await click('/dashboard/guru'), [['close'], ['open', origin + '/dashboard/guru']]);
});

test('waits for existing app tab navigation and focus', async () => {
  const target = origin + '/dashboard/guru/jurnal';
  assert.deepEqual(await click(target, 'open'), [['close'], ['navigate', target], ['focus']]);
});

test('unknown notification destinations fall back to the teacher dashboard', async () => {
  const expected = [['close'], ['open', origin + '/dashboard/guru']];
  for (const url of [undefined, 123, 'https://other.example.invalid/dashboard']) {
    assert.deepEqual(await click(url), expected);
  }
});

test('opens a new tab if the existing one closes during navigation', async () => {
  const target = origin + '/dashboard/guru/jurnal';
  assert.deepEqual(await click(target, 'closed'), [['close'], ['navigate', target], ['open', target]]);
});
