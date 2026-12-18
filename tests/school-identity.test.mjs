import test from 'node:test';
import assert from 'node:assert/strict';
import { generateUsername } from '../src/lib/generate-username.ts';
import { admissionInUse, canJoinSchool, insertInvitedUser, validInviteTarget } from '../src/lib/school-identity.ts';
import { accessAction, memberIdentity } from '../src/lib/account-access.ts';

const pending = {
    id: '01234567-89ab-cdef-0123-456789abcdef', role: 'SUBJECT_TEACHER', is_active: false, school_id: 'a',
    first_name: 'Sam', last_name: 'Otieno', email: 'pending@invite.local', username: 'sam1',
};
const staff = { ...pending, id: 'user_sam', is_active: true, email: 'sam@example.test' };
const invite = { user_id: pending.id, school_id: 'a', role: pending.role };

test('same-named schools and people keep their names while sign-in usernames stay unique', async () => {
    const rows = [];
    let raced = false;
    const db = { from: () => ({
        select() { return this; },
        ilike(_, name) { this.name = name; return this; },
        limit() { return { data: rows.filter(row => row.username.toLowerCase() === this.name) }; },
        insert(row) {
            if (!raced) {
                raced = true;
                return { error: { code: '23505', message: 'users_username_key' } };
            }
            rows.push(row);
            return { error: null };
        },
    }) };
    const base = generateUsername('Sam', 'St Mary’s', 1);
    for (const school_id of ['a', 'b', 'a']) {
        await insertInvitedUser(db, base, { first_name: 'Sam', last_name: 'Otieno', school_id });
    }
    assert.deepEqual(rows.map(r => r.school_id), ['a', 'b', 'a']);
    assert.ok(rows.every(r => r.first_name === 'Sam' && r.last_name === 'Otieno'));
    assert.equal(new Set(rows.map(r => r.username)).size, 3);
    assert.ok(generateUsername('a'.repeat(100), 'school'.repeat(40), 10000).length <= 40);
    assert.ok(generateUsername('王', '学校', 1).length >= 4);
});

test('admission matches only within the school, ignores case and keeps leading zeros', async () => {
    const rows = [{ id: 's1', school_id: 'a', admission_number: 'AB_001' }];
    const db = { from: () => ({
        select() { return this; },
        eq(key, value) { this.data = rows.filter(r => r[key] === value); return this; },
        ilike(key, pattern) {
            assert.equal(key, 'admission_number');
            assert.equal(pattern.includes('\\_'), true);
            return this;
        },
        neq(key, value) { this.data = this.data.filter(r => r[key] !== value); return this; },
    }) };
    assert.equal(await admissionInUse(db, 'a', ' ab_001 '), true);
    assert.equal(await admissionInUse(db, 'b', 'AB_001'), false);
    assert.equal(await admissionInUse(db, 'a', 'AB_001', 's1'), false);
    assert.equal(await admissionInUse(db, 'a', 'AB_1'), false);
});

test('a login may join only while pending, with a matching school or no school', () => {
    const account = { ...staff, role: 'PENDING', school_id: null };
    assert.ok(canJoinSchool(account, 'a'));
    assert.ok(canJoinSchool({ ...account, school_id: 'a' }, 'a'));
    assert.equal(canJoinSchool({ ...account, school_id: 'a' }, 'b'), false);
    assert.equal(canJoinSchool({ ...account, is_active: false }, 'a'), false);
    assert.equal(canJoinSchool(staff, 'a'), false);
});

test('invites cannot move an existing login, reset a disabled account or cross schools or roles', () => {
    assert.ok(validInviteTarget(invite, pending));
    for (const patch of [{ role: 'ADMIN' }, { school_id: 'b' }, { id: 'other' }, { is_active: true }]) {
        assert.equal(validInviteTarget(invite, { ...pending, ...patch }), false);
    }
    assert.ok(validInviteTarget({ ...invite, role: 'STUDENT' }, { ...pending, role: 'STUDENT', is_active: true }));
    const reset = { ...invite, user_id: staff.id };
    assert.ok(validInviteTarget(reset, staff, true));
    assert.equal(validInviteTarget(reset, staff), false);
    assert.equal(validInviteTarget(reset, { ...staff, is_active: false }, true), false);
});

test('access controls act on the exact account without resubmitting classes or roles', () => {
    assert.equal(accessAction(pending).action, 'cancel');
    assert.equal(accessAction({ ...staff, is_active: false }).action, 'restore');
    assert.deepEqual(accessAction(staff).payload, { user_id: 'user_sam', access_action: 'stop' });
    assert.match(memberIdentity(staff), /sam@example.test/);
    assert.doesNotMatch(memberIdentity(pending), /invite.local/);
});
