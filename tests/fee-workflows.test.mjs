import test from 'node:test';
import assert from 'node:assert/strict';
import { afterPayment, computeFeeStatus, feeAmount, feeSummary, isOverdue, referenceProblem } from '../src/lib/fees.ts';
import { findActiveTermId } from '../src/lib/term-calendar.ts';

test('A repeated term name prefers the current Nairobi dates, then the school choice', () => {
    const previous = { id: 'old', name: 'Term 1', start_date: '2025-01-08', end_date: '2025-04-04', is_current: true };
    const current = { id: 'new', name: 'Term 1', start_date: '2026-01-08', end_date: '2026-04-04' };
    const opening = new Date('2026-01-07T21:00:00Z');
    assert.equal(findActiveTermId([previous, current], opening), 'new');
    assert.equal(findActiveTermId([current, previous], new Date('2026-04-12')), 'old');
    assert.equal(findActiveTermId([{ ...previous, is_current: false }, current], new Date('2026-04-12')), 'new');
    assert.equal(findActiveTermId([], opening), null);
});

test('Fees become overdue after the full due date in Kenya', () => {
    const midnight = Date.parse('2026-03-01T21:00:00Z');
    assert.equal(isOverdue('2026-03-01', 10, midnight - 1), false);
    assert.equal(isOverdue('2026-03-01', 10, midnight), true);
    assert.equal(isOverdue('2026-03-01', 0, midnight), false);
    assert.equal(isOverdue(null, 10, midnight), false);
});

test('One family’s overpayment cannot hide another learner’s arrears', () => {
    const summary = feeSummary([
        { totalFee: 5000, paidAmount: 6500, balance: -1500 },
        { totalFee: 5000, paidAmount: 3500, balance: 1500, dueDate: '2000-01-01' },
    ]);
    assert.deepEqual(summary, { billed: 10000, received: 10000, owed: 1500, credit: 1500, overdue: 1500, late: 1, coverage: 85 });
    assert.equal(feeSummary([]).coverage, null);
    assert.equal(computeFeeStatus(0, 0), 'PAID');
    assert.equal(computeFeeStatus(5000, 3500), 'PARTIAL');
    assert.equal(computeFeeStatus(5000, 6500), 'OVERPAID');
});

test('Shillings, part payments and M-Pesa references are validated without truncation', () => {
    assert.equal(feeAmount(' 2,500.50 '), 2500.5);
    assert.equal(feeAmount(0), 0);
    for (const value of ['', '25,00', '1.345', '20x', '1e4', -1, null, false, Infinity]) assert.equal(feeAmount(value), null);
    assert.equal(afterPayment(2500.50, 1000.40), 1500.10);
    assert.equal(afterPayment(15.10, 20.20), -5.10);
    assert.equal(referenceProblem('MPESA', ' qgx7zz99aa '), null);
    assert.ok(referenceProblem('MPESA', ''));
    assert.ok(referenceProblem('MPESA', '123'));
    assert.equal(referenceProblem('CASH', null), null);
});
