'use client';

import Link from 'next/link';
import { ClipboardCheck, ReceiptText, Users, WalletCards } from 'lucide-react';
import { PLATFORM_BILLING_PATH } from '@/lib/school-billing';

const sections = [
    { label: 'Subscriptions', href: PLATFORM_BILLING_PATH, icon: ReceiptText },
    { label: 'Users', href: PLATFORM_BILLING_PATH + '?tab=users', icon: Users },
    { label: 'Approvals', href: '/dashboard/pending-schools', icon: ClipboardCheck },
    { label: 'Payment details', href: PLATFORM_BILLING_PATH + '?tab=payments', icon: WalletCards },
] as const;

export function OwnerNav({ active }: { active: typeof sections[number]['label'] }) {
    return <>
        <h1 className="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">Owner dashboard</h1>
        <nav aria-label="Owner dashboard" className="mb-6 grid grid-cols-2 gap-1 rounded-2xl border border-border bg-card p-1.5 shadow-xs sm:grid-cols-4">
            {sections.map(({ label, href, icon: Icon }) => (
                <Link key={label} href={href} aria-current={label === active ? 'page' : undefined}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-1 text-center text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground sm:gap-2 sm:text-sm">
                    <Icon aria-hidden className="size-4 shrink-0" />{label}
                </Link>
            ))}
        </nav>
    </>;
}
