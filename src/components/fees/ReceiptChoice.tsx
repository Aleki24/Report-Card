'use client';
import { useRef } from 'react';
import { Receipt, X } from 'lucide-react';
import { feeReceiptUrl } from '@/lib/fee-account';

export function ReceiptChoice({
    id,
    number = '',
    compact = false,
}: {
    id: string;
    number?: string;
    compact?: boolean;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    return (
        <>
            <button
                type="button"
                title="Download receipt"
                aria-label={'Download receipt ' + number}
                aria-haspopup="dialog"
                className={
                    compact
                        ? 'btn-icon text-muted-foreground hover:text-foreground'
                        : 'btn-secondary h-10 shrink-0 rounded-lg px-3 text-xs'
                }
                onClick={() => dialog.current?.showModal()}
            >
                <Receipt size={14} aria-hidden="true" />
                {!compact && 'Receipt'}
            </button>
            <dialog
                ref={dialog}
                aria-label="Receipt layout"
                className="m-auto w-[min(90vw,380px)] whitespace-normal rounded-2xl bg-card p-5 text-left text-foreground shadow-xl backdrop:bg-slate-950/40"
            >
                <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                        <h3 className="text-base font-bold">Download receipt</h3>
                        <p className="break-all text-xs text-muted-foreground">{number}</p>
                    </div>
                    <button
                        type="button"
                        className="btn-icon"
                        aria-label="Close"
                        onClick={() => dialog.current?.close()}
                    >
                        <X size={18} />
                    </button>
                </div>
                {(['standard', 'ledger'] as const).map((layout) => (
                    <a
                        key={layout}
                        target="_blank"
                        rel="noreferrer"
                        href={feeReceiptUrl(id, layout)}
                        className="mt-2 block rounded-xl border border-border p-3 hover:border-primary hover:bg-primary/5"
                        onClick={() => dialog.current?.close()}
                    >
                        <span className="block text-sm font-semibold">
                            {layout === 'standard' ? 'Standard' : 'Ledger'}
                        </span>
                        <span className="text-xs text-muted-foreground">
                            {layout === 'standard'
                                ? 'Original A5 receipt'
                                : 'Itemised payment and highlighted balance'}
                        </span>
                    </a>
                ))}
            </dialog>
        </>
    );
}
