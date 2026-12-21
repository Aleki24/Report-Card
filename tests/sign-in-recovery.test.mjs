import assert from 'node:assert/strict';
import test from 'node:test';
import { googleRequest, recoveryEmail, requestSignInEmail } from '../mobile/lib/signInRecovery.ts';

const redirectUrl = 'skulbase://sso-callback';
const email = 'teacher+east@example.org';

test('ordinary Google, registration and invite requests have no email hint or forced consent', () => {
  assert.deepEqual(googleRequest(redirectUrl), { strategy: 'oauth_google', redirectUrl });
});

test('Google recovery explicitly selects an email without forcing the account chooser', () => {
  assert.deepEqual(googleRequest(redirectUrl, '  ' + email + '  '), {
    strategy: 'oauth_google', redirectUrl, oidcLoginHint: email, oidcPrompt: 'consent',
  });
});

test('invalid input and generated school addresses never start recovery', async () => {
  for (const value of ['', 'teacher', 'a@school.LOCAL', 'a@b', 'a @b.co', 'a@b@c.co', '<a@b.com>']) {
    assert.equal(recoveryEmail(value), null);
    assert.throws(() => googleRequest(redirectUrl, value), /email address/);
    assert.equal(await requestSignInEmail({ create: assert.fail }, value, assert.fail), false);
  }
});

const factor = { strategy: 'email_code', emailAddressId: 'email_current', safeIdentifier: 't***@example.org' };

test('email sign-in sends only the email factor from the current Clerk attempt', async () => {
  const attempt = {
    status: 'needs_first_factor',
    supportedFirstFactors: [{ strategy: 'phone_code' }, { strategy: 'password' }, factor],
  };
  const clerk = {
    supportedFirstFactors: [{ ...factor, emailAddressId: 'previous' }],
    async create(params) {
      assert.deepEqual(params, { identifier: email });
      return attempt;
    },
  };
  const sent = [];
  assert.equal(await requestSignInEmail(clerk, ' ' + email, async (...args) => sent.push(args)), true);
  assert.deepEqual(sent, [[attempt, factor]]);
});

test('email sign-in cannot replace a second factor or send to a placeholder', async () => {
  for (const [status, options] of [
    ['needs_second_factor', [factor]],
    ['needs_client_trust', [factor]],
    ['complete', [factor]],
    ['needs_first_factor', [{ strategy: 'phone_code' }, { strategy: 'reset_password_email_code' }]],
    ['needs_first_factor', [{ ...factor, safeIdentifier: 's***@student.local' }]],
    ['needs_first_factor', [{ ...factor, emailAddressId: undefined }]],
    ['needs_first_factor', null],
  ]) {
    const clerk = { create: async () => ({ status, supportedFirstFactors: options }) };
    assert.equal(await requestSignInEmail(clerk, email, assert.fail), false);
  }
});

test('no automatic retry or fallback if delivery is rate-limited', async () => {
  let count = 0;
  const clerk = { create: async () => ({ status: 'needs_first_factor', supportedFirstFactors: [factor] }) };
  await assert.rejects(requestSignInEmail(clerk, email, async () => {
    count++;
    throw new Error('rate limited');
  }), /rate limited/);
  assert.equal(count, 1);
});

import { resetPhoneSession, canResetSignIn, isSessionConflict } from '../mobile/lib/signInRecovery.ts';
import { bounded as limitReset } from '../mobile/lib/googleSession.ts';

test('Android recognises the saved session message without treating MFA or password errors as conflicts', () => {
    assert.ok(isSessionConflict('session_exists'));
    assert.ok(isSessionConflict(undefined, "You're already signed in."));
    assert.ok(canResetSignIn('This sign-in is no longer current. (G-EXPIRED)'));
    assert.equal(canResetSignIn('(G-MFA)'), false);
    assert.equal(canResetSignIn('Incorrect password.'), false);
});

test('explicit reset ends only the one unselected phone session, after a refresh', async () => {
    const saved = { id: 'one', status: 'active' };
    const calls = [];
    const client = { id: 'phone', sessions: [], reload: async () => { client.sessions = [saved]; } };
    const clerk = { client, session: null, signOut: async params => {calls.push(params);client.sessions=[];} };
    assert.equal(await resetPhoneSession(clerk, limitReset), 'reset');
    assert.deepEqual(calls, [{ sessionId: 'one' }]);
    clerk.signOut = async () => {};
    assert.equal(await resetPhoneSession(clerk, limitReset), 'changed');
    clerk.signOut = assert.fail;
    client.reload = async () => { client.sessions = [saved, {id:'second', status:'pending'}]; };
    assert.equal(await resetPhoneSession(clerk, limitReset), 'changed');
    client.sessions = [saved];
    client.reload = async () => { client.sessions = [{...saved,id:'different'}]; };
    assert.equal(await resetPhoneSession(clerk, limitReset), 'changed');
    client.reload = async () => { client.sessions = []; };
    assert.equal(await resetPhoneSession(clerk, limitReset), 'empty');
    client.reload = async () => { clerk.session = saved; };
    assert.equal(await resetPhoneSession(clerk, limitReset), 'changed');
    client.reload = assert.fail;
    assert.equal(await resetPhoneSession(clerk, limitReset), 'changed');
});
