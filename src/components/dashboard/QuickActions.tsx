import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { hueForHref } from '@/components/ui/pageHues';
import { TONES } from '@/components/ui/tones';

export interface QuickActionItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** One line under the label; shown from the `sm` breakpoint up. */
  desc?: string;
}

/** A row of shortcut tiles, each tinted by the page it opens. */
export function QuickActions({ items }: { items: readonly QuickActionItem[] }) {
  return (
    <ul className={cn('grid gap-2.5', items.length === 8 ? 'grid-cols-2 sm:grid-cols-4 xl:grid-cols-8' : 'grid-cols-[repeat(auto-fit,minmax(min(112px,100%),1fr))]')}>
      {items.map(({ label, href, icon: Icon, desc }) => {
        const tone = TONES[hueForHref(href)];
        return (
          <li key={label} className="min-w-0">
            <Link href={href} className={cn('group flex h-full min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card px-2 py-3 text-center no-underline shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md', tone.hover)}>
              <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', tone.text)} aria-hidden><Icon className="size-6" /></span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold leading-tight text-foreground sm:text-[13px]">{label}</span>
                {desc && <span className="mt-0.5 hidden truncate text-xs text-muted-foreground sm:block">{desc}</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
