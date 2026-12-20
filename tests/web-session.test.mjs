import test from 'node:test';
import assert from 'node:assert/strict';
import { activateWebSession } from '../src/lib/activate-web-session.ts';

const current = { id: 'current', user: { id: 'teacher' }, status: 'active' };
const other = { id: 'other', user: { id: 'another' }, status: 'active' };

function fixture(sessions = [current]) {
  const clerk = { session: null, client: { sessions, reload: assert.fail } };
  const calls = [];
  const activate = async ({ session }) => {
    calls.push(session);
    clerk.session = clerk.client.sessions.find(s => s.id === session);
  };
  return { clerk, calls, activate };
}

test('web opens only the requested session, even if the list arrives late', async () => {
  const { clerk, calls, activate } = fixture([other]);
  let reloads = 0;
  clerk.client.reload = async () => { reloads++; clerk.client.sessions.push(current); };
  await activateWebSession(clerk, 'current', activate);
  await activateWebSession(clerk, 'current', activate, 'teacher');
  assert.equal(reloads, 1);
  assert.deepEqual(calls, ['current']);
  assert.equal(clerk.session, current);
});

test('a missing session or a no-op activation cannot unlock the dashboard', async () => {
  const { clerk } = fixture();
  await assert.rejects(activateWebSession(clerk, '', assert.fail), /G-ACTIVE/);
  await assert.rejects(activateWebSession(clerk, 'current', async () => {}), /G-ACTIVE/);
  clerk.client.sessions = [other];
  clerk.client.reload = async () => {};
  await assert.rejects(activateWebSession(clerk, 'current', assert.fail), /G-ACTIVE/);
});

test('an invitation cannot be linked to another account or an incomplete session', async () => {
  const { clerk } = fixture();
  clerk.client.reload = async () => {};
  await assert.rejects(activateWebSession(clerk, 'current', assert.fail, 'another'), /G-ACTIVE/);
  for (const status of ['pending', 'abandoned', 'revoked', 'expired']) {
    clerk.client.sessions = [{ ...current, status }];
    await assert.rejects(activateWebSession(clerk, 'current', assert.fail, 'teacher'), /G-ACTIVE/);
  }
  clerk.session = other;
  await assert.rejects(activateWebSession(clerk, 'current', assert.fail), /G-ACTIVE/);
});

test('a different login during a refresh or activation is never selected', async () => {
  const { clerk } = fixture([]);
  clerk.client.reload = async () => { clerk.client.sessions = [current, other]; clerk.session = other; };
  await assert.rejects(activateWebSession(clerk, 'current', assert.fail), /G-ACTIVE/);
  clerk.session = null;
  await assert.rejects(activateWebSession(clerk, 'current', async () => { clerk.session = other; }), /G-ACTIVE/);
});
