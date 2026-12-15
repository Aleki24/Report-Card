import test from 'node:test';
import assert from 'node:assert/strict';
import { directoryUrl, loginLabel } from '../src/lib/owner-directory.ts';
import { isPlaceholderEmail } from '../src/lib/placeholder-email.ts';

test('directory links retain the school, page and literal search text', () => {
    const url = new URL(directoryUrl('school-one', 2, '  a+b@example.com & team  '), 'https://example.test');
    assert.equal(url.searchParams.get('school'), 'school-one');
    assert.equal(url.searchParams.get('page'), '2');
    assert.equal(url.searchParams.get('q'), 'a+b@example.com & team');
});

test('login history distinguishes unlinked, unavailable, and never signed in', () => {
    assert.equal(new Set(['unlinked', 'unavailable', 'never'].map(loginLabel)).size, 3);
    const stamp = loginLabel(Date.parse('2026-03-01T05:30:00Z'));
    assert.match(stamp, /8:30/);
    assert.match(stamp, /EAT$/);
});

test('synthetic learner and staff addresses stay out of the directory', () => {
    assert.equal(isPlaceholderEmail('123@student.local'), true);
    assert.equal(isPlaceholderEmail('teacher@school.school.local'), true);
    assert.equal(isPlaceholderEmail('teacher@example.test'), false);
});
