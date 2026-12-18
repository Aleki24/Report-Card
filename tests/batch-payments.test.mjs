import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareBatchPayments } from '../src/lib/fees.ts';
import { redirectSystemPath } from '../mobile/app/+native-intent.ts';

const row = (id, payNow, method, reference = '') => ({ id, name: id, payNow, method, reference });

test('batch preserves per-learner methods, cents and leading zeros, skipping unpaid rows', () => {
    const sheet = prepareBatchPayments([
        row('A', '1,000.10', undefined, ' qgx7 zz99aa '),
        row('B', '20.20', 'CASH', 'old'),
        row('C', '30', 'BANK', ' ft 24 '),
        row('D', '50', 'CHEQUE', '004512'),
        row('E', '100', 'OTHER'),
        row('F', ''), row('G', '0'),
    ], 'MPESA');
    assert.equal(sheet.total, 1200.30);
    assert.deepEqual([...sheet.payments.values()].map(p => [p.method, p.reference]), [
        ['MPESA', 'QGX7ZZ99AA'], ['CASH', null], ['BANK', 'FT24'], ['CHEQUE', '004512'], ['OTHER', null],
    ]);
});

test('one invalid payment stops the whole sheet before submission', () => {
    for (const invalid of [
        row('B', '5', 'MPESA', 'short'), row('B', '5', 'MPESA'), row('B', '5', 'BANK'),
        row('B', '5', 'CHEQUE'), row('B', '5', 'PESAPAL'), row('B', '', 'BANK', 'FT52'),
        row('B', '-5'), row('B', '3.456'), row('B', '1,20'),
    ]) {
        const result = prepareBatchPayments([row('A', '20'), invalid], 'CASH');
        assert.match(result.error, /^B /);
        assert.equal(result.payments, undefined);
    }
});

test('references are checked for duplicates after normalization', () => {
    const result = prepareBatchPayments([
        row('Ann', '300', 'MPESA', 'QGX7ZZ99AA'), row('Ben', '100', 'MPESA', ' qgx7 zz99aa '),
    ], 'CASH');
    assert.match(result.error, /Ben and Ann.*same reference/);
});

test('only the Google return is reserved for the open browser flow', () => {
    for (const path of ['skulbase://sso-callback?code=test', 'skulbase:///sso-callback/#test', '/sso-callback']) {
        assert.equal(redirectSystemPath({ path, initial: false }), null);
        assert.equal(redirectSystemPath({ path, initial: true }), '/sso-callback');
    }
    for (const path of ['skulbase://activate?invite=test', 'skulbase://sso-callback-other']) {
        assert.equal(redirectSystemPath({ path, initial: false }), path);
    }
});
