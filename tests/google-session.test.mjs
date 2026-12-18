import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForGoogle } from '../mobile/lib/googleSession.ts';

function appState() {
  let listener;
  return {
    currentState: 'active',
    addEventListener(event, fn) {
      assert.equal(event, 'change');
      listener = fn;
      return { remove() { listener = undefined; } };
    },
    change(state) { listener(state); },
    listening() { return !!listener; },
  };
}

test('switching to Google or Messages does not time out an Android login', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const app = appState();
  const flow = Promise.withResolvers();
  const result = waitForGoogle(flow.promise, app);
  t.mock.timers.tick(5_000);
  app.change('background');
  t.mock.timers.tick(240_000);
  app.change('active');
  t.mock.timers.tick(1_000);
  flow.resolve('original session');
  assert.equal(await result, 'original session');
  assert.equal(app.listening(), false);
});

test('a missing return or stuck launch still times out and releases the listener', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const returned of [true, false]) {
    const app = appState();
    const result = waitForGoogle(new Promise(() => {}), app);
    if (returned) {
      app.change('background');
      app.change('active');
    }
    t.mock.timers.tick(120_001);
    await assert.rejects(result, /too long/);
    assert.equal(app.listening(), false);
  }
});

test('a cancelled or rejected tab cleans up even before Android comes back', async () => {
  const app = appState();
  const result = waitForGoogle(Promise.resolve('cancel'), app);
  app.change('background');
  assert.equal(await result, 'cancel');
  assert.equal(app.listening(), false);
  await assert.rejects(waitForGoogle(Promise.reject(new Error('offline')), app), /offline/);
  assert.equal(app.listening(), false);
});
