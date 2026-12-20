'use client';

import Link from 'next/link';
import { BookOpen, ClipboardCheck, ReceiptText, Users, WalletCards } from 'lucide-react';
import { PLATFORM_BILLING_PATH } from '@/lib/school-billing';

const sections = [
    { label: 'Subscriptions', href: PLATFORM_BILLING_PATH, icon: ReceiptText },
    { label: 'Users', href: PLATFORM_BILLING_PATH + '?tab=users', icon: Users },
    { label: 'Approvals', href: '/dashboard/pending-schools', icon: ClipboardCheck },
    { label: 'Payment details', href: PLATFORM_BILLING_PATH + '?tab=payments', icon: WalletCards },
    { label: 'Resources', href: PLATFORM_BILLING_PATH + '?tab=resources', icon: BookOpen },
] as const;

export function OwnerNav({ active }: { active: typeof sections[number]['label'] }) {
    return <>
        <h1 className="page-title mb-5">Owner dashboard</h1>
        <nav aria-label="Owner dashboard" className="mb-6 grid grid-cols-2 gap-1 rounded-2xl border border-border bg-card p-1.5 shadow-xs md:grid-cols-5 [&>a:last-child]:max-md:col-span-2">
            {sections.map(({ label, href, icon: Icon }) => (
                <Link key={label} href={href} aria-current={label === active ? 'page' : undefined}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-1 text-center text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground md:gap-2 md:text-sm">
                    <Icon aria-hidden className="size-4 shrink-0" />{label}
                </Link>
            ))}
        </nav>
    </>;
}
