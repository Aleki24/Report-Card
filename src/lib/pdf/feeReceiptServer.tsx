import React from 'react';
import { LedgerReceipt } from './LedgerReceipt';
import QRCode from 'qrcode';
import { renderToBuffer } from '@react-pdf/renderer';
import { FeeReceiptDocument, type FeeReceiptData } from './FeeReceiptDocument';

/** Where a receipt's QR leads: the public check of that receipt. */
export const receiptVerifyUrl = (origin: string, paymentId: string) => `${origin.replace(/\/$/, '')}/verify/receipt/${paymentId}`;

/** Server-only — must never be imported in client components. */
export async function generateFeeReceiptPDF(data: Omit<FeeReceiptData, 'qrDataUri'>, layout: 'standard' | 'ledger' = 'standard'): Promise<Buffer> {
    // A receipt without its QR still prints; the address under it still works.
    const qrDataUri = await QRCode.toDataURL(data.verifyUrl, { width: 180, margin: 0 }).catch(() => null);
    const Receipt = layout === 'ledger' ? LedgerReceipt : FeeReceiptDocument;
    return Buffer.from(await renderToBuffer(<Receipt data={{ ...data, qrDataUri }} />));
}
