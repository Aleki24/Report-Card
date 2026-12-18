import test from 'node:test';
import assert from 'node:assert/strict';
import { completeGoogleProfile } from '../mobile/lib/googleRegistration.ts';

test('Google registration supplies the invited username without changing it', async () => {
    const profile = { status: 'missing_requirements', missingFields: ['username'],
        update: async fields => ({ ...fields, status: 'complete' }) };
    const done = await completeGoogleProfile(profile, ' schoolteacher1 ', () => false);
    assert.deepEqual(done, { username: 'schoolteacher1', status: 'complete' });
});

test('Google retries a generated username collision but never retries other errors', async () => {
    let attempts = 0;
    const profile = { status: 'missing_requirements', firstName: 'Sam', missingFields: ['username'],
        update: async fields => {
            attempts++;
            if (attempts === 1) throw new Error('taken');
            return fields;
        } };
    assert.match((await completeGoogleProfile(profile, undefined, err => err.message === 'taken')).username, /^sam[0-9]{6}$/);
    assert.equal(attempts, 2);
    attempts = 0;
    await assert.rejects(completeGoogleProfile(profile, undefined, () => false), /taken/);
    assert.equal(attempts, 1);
    attempts = 0;
    await assert.rejects(completeGoogleProfile(profile, 'myusername', () => true), /taken/);
    assert.equal(attempts, 1);
});

test('Google registration preserves outstanding verification and consent requirements', async () => {
    for (const fields of [[], ['legal_accepted'], ['phone_number']]) {
        const profile = { status: 'missing_requirements', missingFields: fields, unverifiedFields: ['email_address'] };
        assert.equal(await completeGoogleProfile(profile, undefined, () => false), profile);
    }
});
