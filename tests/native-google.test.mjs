import test from 'node:test';
import assert from 'node:assert/strict';
import { pickGoogleAccount, exchangeGoogleToken } from '../mobile/lib/nativeGoogle.ts';
import { bounded } from '../mobile/lib/googleSession.ts';

function picker(presentExplicitSignIn) {
    return {
        webClientId: '123-test.apps.googleusercontent.com',
        nonce: () => 'one-use-nonce',
        module: {
            configure: options => assert.deepEqual(options, { webClientId: '123-test.apps.googleusercontent.com' }),
            presentExplicitSignIn,
        },
    };
}

test('Android requests the explicit account selector with a nonce and ignores profile claims', async () => {
    const token = await pickGoogleAccount(picker(async params => {
        assert.deepEqual(params, { nonce: 'one-use-nonce' });
        return { type: 'success', data: { idToken: 'token-for-clerk', user: { id: 'not-a-session' } } };
    }));
    assert.equal(token, 'token-for-clerk');
});

test('picker cancellation does not trigger a second request and native errors stay private', async () => {
    assert.equal(await pickGoogleAccount(picker(async () => { throw { code: 'SIGN_IN_CANCELLED' }; })), null);
    assert.equal(await pickGoogleAccount(picker(async () => ({ type: 'cancelled' }))), null);
    await assert.rejects(pickGoogleAccount(picker(async () => ({ type: 'success', data: {} }))), /G-DEVICE/);
    await assert.rejects(pickGoogleAccount(picker(async () => { throw new Error('private account'); })),
        error => /G-DEVICE/.test(error.message) && !error.message.includes('private'));
    await assert.rejects(pickGoogleAccount({ ...picker(assert.fail), webClientId: '' }), /G-CONFIG/);
});

function fixture(status = 'complete') {
    const signIn = {
        id: 'current', status,
        createdSessionId: status === 'complete' ? 'right-session' : null,
        firstFactorVerification: { status: 'verified' },
        async create(params) {
            assert.deepEqual(params, { strategy: 'google_one_tap', token: 'from-device' });
            return signIn;
        },
    };
    const signUp = { createdSessionId: 'stale', create: assert.fail };
    const clerk = { client: { id: 'same', signIn, signUp }, session: null, setActive: assert.fail };
    return { signIn, signUp, clerk };
}

const exchange = clerk => exchangeGoogleToken(clerk, 'from-device',
    error => error.code === 'external_account_not_found', bounded);

test('existing accounts and MFA never use an old signup or activate early', async () => {
    for (const status of ['complete', 'needs_second_factor', 'needs_client_trust']) {
        const { clerk, signIn } = fixture(status);
        const result = await exchange(clerk);
        assert.equal(result.signIn, signIn);
        assert.equal(result.createdSessionId, status === 'complete' ? 'right-session' : null);
        assert.equal(result.signUp, undefined);
        assert.equal(result.authSessionResult, null);
        assert.equal(result.native, true);
    }
});

test('a transferable sign-in continues only that registration, preserving required fields', async () => {
    const { clerk, signIn, signUp } = fixture('needs_first_factor');
    signIn.firstFactorVerification.status = 'transferable';
    const fresh = { status: 'missing_requirements', missingFields: ['username'], createdSessionId: null };
    signUp.create = async params => { assert.deepEqual(params, { transfer: true }); return fresh; };
    assert.equal((await exchange(clerk)).signUp, fresh);
    signIn.create = async () => ({ ...signIn, id: 'wrong-attempt' });
    await assert.rejects(exchange(clerk), /G-EXPIRED/);
});

test('only the explicit Clerk new-account response allows a fresh signup', async () => {
    const { clerk, signIn, signUp } = fixture();
    signIn.create = async () => { throw new Error('invalid token'); };
    await assert.rejects(exchange(clerk), /invalid token/);
    signIn.create = async () => { throw { code: 'external_account_not_found' }; };
    signUp.create = async params => {
        assert.deepEqual(params, { strategy: 'google_one_tap', token: 'from-device' });
        return { createdSessionId: 'new' };
    };
    assert.equal((await exchange(clerk)).createdSessionId, 'new');
    clerk.session = { id: 'another' };
    await assert.rejects(exchange(clerk), /G-READY/);
});

test('a superseded Android attempt cannot activate or transfer the previous account', async () => {
    const { clerk, signIn } = fixture();
    signIn.create = async () => {
        clerk.client.signIn = { id: 'a-different-attempt' };
        return signIn;
    };
    await assert.rejects(exchange(clerk), /G-EXPIRED/);
    clerk.client.signIn = signIn;
    signIn.create = async () => {
        clerk.client = { ...clerk.client, id: 'replaced' };
        return signIn;
    };
    await assert.rejects(exchange(clerk), /G-EXPIRED/);
});

test('a stale session id cannot bypass an unfinished Google challenge', async () => {
    const { clerk, signIn } = fixture('needs_second_factor');
    signIn.createdSessionId = 'old-session';
    assert.equal((await exchange(clerk)).createdSessionId, null);
});

test('a transferred registration must still be current when the exchange finishes', async () => {
    const { clerk, signIn, signUp } = fixture('needs_first_factor');
    signIn.firstFactorVerification.status = 'transferable';
    signUp.create = async () => {
        clerk.client.signUp = { id: 'new' };
        return { id: 'old', status: 'complete', createdSessionId: 'old-session' };
    };
    await assert.rejects(exchange(clerk), /G-EXPIRED/);
});
