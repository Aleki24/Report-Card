import test from 'node:test';
import assert from 'node:assert/strict';
import { activateGoogleSession, waitForGoogle, openGoogleTab, callbackNonce, isGoogleReturn, matchesGoogleAttempt } from '../mobile/lib/googleSession.ts';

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

const redirect = 'skulbase://sso-callback';
const link = redirect + '?rotating_token_nonce=example%2Bnonce%3D';

function androidTab() {
  const listeners = new Set();
  let receive;
  const app = {
    currentState: 'active',
    addEventListener(_, fn) {
      listeners.add(fn);
      return { remove() { listeners.delete(fn); } };
    },
  };
  const done = openGoogleTab(redirect, app, fn => {
    receive = fn;
    return { remove() { receive = null; } };
  }, async () => {
    assert.ok(receive, 'listener attached before browser launch');
    return { type: 'opened' };
  });
  return {
    done,
    change: state => listeners.forEach(fn => fn(state)),
    send: url => receive?.(url),
    cleaned: () => !receive && !listeners.size,
  };
}

for (const early of [false, true]) {
  test('callback ' + (early ? 'before' : 'after') + ' Android resumes wins exactly once', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const tab = androidTab();
    tab.change('background');
    t.mock.timers.tick(180_000);
    tab.send(redirect + '-other?rotating_token_nonce=wrong');
    if (early) tab.send(link);
    tab.change('active');
    t.mock.timers.tick(600);
    tab.send(link);
    tab.send(redirect + '?rotating_token_nonce=duplicate');
    assert.equal(callbackNonce(await tab.done, redirect), 'example+nonce=');
    assert.ok(tab.cleaned());
  });
}

test('a real dismissal is bounded, while switching away again cancels the grace timer', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tab = androidTab();
  tab.change('background');
  tab.change('active');
  tab.change('background');
  t.mock.timers.tick(60_000);
  tab.change('active');
  t.mock.timers.tick(4_001);
  await assert.rejects(tab.done, /G-RETURN/);
  assert.ok(tab.cleaned());
  tab.send(link);
});

test('reject unrelated, denied and ambiguous returns without printing callback data', () => {
  const other = 'https://skulbase.com/sso-callback';
  for (const url of [other, redirect + '.extra', redirect + '/other', redirect + '@other']) {
    assert.equal(isGoogleReturn(url, redirect), false);
  }
  assert.equal(callbackNonce(link.replace('://', ':///'), redirect), 'example+nonce=');
  assert.throws(() => callbackNonce(link + '&error=private', redirect), /G-DENIED/);
  assert.throws(() => callbackNonce(link + '&rotating_token_nonce=two', redirect), /G-LINK/);
  assert.throws(() => callbackNonce(redirect + '?session_id=untrusted', redirect), /G-LINK/);
});

test('cold return requires the same outstanding Clerk attempt within 15 minutes', () => {
  const marker = JSON.stringify({ id: 'attempt', started: 500 });
  assert.ok(matchesGoogleAttempt(marker, 'attempt', 600));
  for (const invalid of [undefined, null, '', 'malformed', '{}']) {
    assert.equal(matchesGoogleAttempt(invalid, 'attempt', 600), false);
  }
  assert.equal(matchesGoogleAttempt(marker, undefined, 600), false);
  assert.equal(matchesGoogleAttempt(marker, 'other', 600), false);
  assert.equal(matchesGoogleAttempt(marker, 'attempt', 400), false);
  assert.equal(matchesGoogleAttempt(marker, 'attempt', 900_500), false);
});

test('refresh a lagging Clerk client once, then activate only the returned session', async () => {
  let refreshes = 0;
  const current = { id: 'current', status: 'active' };
  const clerk = {
    session: null,
    client: {
      sessions: [{ id: 'unrelated', status: 'active' }],
      async reload() { refreshes++; this.sessions.push(current); },
    },
  };
  const selected = [];
  const activate = async ({ session }) => {
    selected.push(session);
    clerk.session = clerk.client.sessions.find(s => s.id === session);
  };
  await activateGoogleSession(clerk, 'current', activate);
  await activateGoogleSession(clerk, 'current', activate);
  assert.equal(refreshes, 1);
  assert.deepEqual(selected, ['current']);
  await assert.rejects(activateGoogleSession(clerk, 'unrelated', activate), /G-ACTIVE/);
  assert.equal(clerk.session.id, 'current');
});

test('a missing or revoked session never calls setActive, and a no-op activation fails visibly', async () => {
  const clerk = { session: null, client: { sessions: [{ id: 'revoked', status: 'revoked' }], async reload() {} } };
  let calls = 0;
  const noop = async () => { calls++; };
  for (const id of ['missing', 'revoked']) {
    await assert.rejects(activateGoogleSession(clerk, id, noop), /G-ACTIVE/);
  }
  assert.equal(calls, 0);
  clerk.client.sessions.push({ id: 'ready', status: 'active' });
  await assert.rejects(activateGoogleSession(clerk, 'ready', noop), /G-ACTIVE/);
  assert.equal(calls, 1);
});
