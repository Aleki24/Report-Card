import test from 'node:test';
import assert from 'node:assert/strict';
import { feeReceiptUrl, receiptDateTime } from '../src/lib/fee-account.ts';
import { isReportTemplateId, DEFAULT_TEMPLATE, REPORT_TEMPLATES } from '../src/lib/pdf/templateMeta.ts';

test('Standard receipt URL stays stable and Ledger is opt-in for the same payment', () => {
    const url = '/api/school/fees/payments/abc/receipt';
    assert.equal(feeReceiptUrl('abc'), url);
    assert.equal(feeReceiptUrl('abc', 'standard'), url);
    assert.equal(feeReceiptUrl('abc', 'ledger'), url + '?layout=ledger');
    assert.equal(feeReceiptUrl('abc', 'unknown'), url);
});

test('Receipt printed shortly after midnight shows the Nairobi date, independent of server timezone', () => {
    assert.equal(receiptDateTime('2026-10-07T20:59:59Z'), '7 Oct 2026, 23:59');
    assert.equal(receiptDateTime('2026-10-07T21:00:00Z'), '8 Oct 2026, 00:00');
});

test('Report choices retain all stored IDs and classic stays the default', () => {
    assert.equal(DEFAULT_TEMPLATE, 'classic');
    const ids = REPORT_TEMPLATES.map((t) => t.id);
    assert.deepEqual(ids, ['classic', 'modern', 'minimal', 'progress', 'horizon']);
    for (const id of ids) assert.ok(isReportTemplateId(id));
    for (const bad of [undefined, null, 'toString', '__proto__', 'classic ', 'Horizon']) {
        assert.equal(isReportTemplateId(bad), false);
    }
});
