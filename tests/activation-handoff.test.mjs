import test from 'node:test';
import assert from 'node:assert/strict';
import { clearPendingActivation, readPendingActivation, savePendingActivation } from '../src/lib/activation-link.ts';

function storage() {
  const items = new Map();
  return {
    setItem: (key, value) => items.set(key, String(value)),
    getItem: key => items.get(key) ?? null,
    removeItem: key => items.delete(key),
  };
}

test('an invitation can return in a new browser tab and is cleared after activation', t => {
  globalThis.window = { sessionStorage: storage(), localStorage: storage() };
  t.after(() => { delete globalThis.window; });
  savePendingActivation('ABC123', 'teacher1');
  window.sessionStorage = storage();
  assert.deepEqual(readPendingActivation(), { code: 'ABC123', username: 'teacher1' });
  clearPendingActivation();
  assert.equal(readPendingActivation().code, null);
});

test('a blocked storage area does not break handoff and expired codes cannot follow the next account', t => {
  globalThis.window = { sessionStorage: storage(), get localStorage() { throw new Error('blocked'); } };
  t.after(() => { delete globalThis.window; });
  const now = Date.now();
  const time = t.mock.method(Date, 'now', () => now);
  savePendingActivation('ABC123', 'teacher1');
  assert.equal(readPendingActivation().code, 'ABC123');
  time.mock.mockImplementation(() => now + 15 * 60_000);
  assert.equal(readPendingActivation().code, null);
  assert.equal(window.sessionStorage.getItem('activate_invite_code'), null);
  assert.equal(window.sessionStorage.getItem('activate_username'), null);
});

test('stale handoffs from older versions without an attempt time are discarded', t => {
  globalThis.window = { sessionStorage: storage(), localStorage: storage() };
  t.after(() => { delete globalThis.window; });
  window.localStorage.setItem('activate_invite_code', 'ABC123');
  window.localStorage.setItem('activate_username', 'previous');
  assert.deepEqual(readPendingActivation(), { code: null, username: null });
});
