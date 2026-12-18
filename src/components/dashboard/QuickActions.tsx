import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { hueForHref } from '@/components/ui/pageHues';
import { TONES } from '@/components/ui/tones';

export interface QuickActionItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Supporting text below the label when the container is wide enough. */
  desc?: string;
}

/** A row of shortcut tiles, each tinted by the page it opens. */
export function QuickActions({ items }: { items: readonly QuickActionItem[] }) {
  const detailed = items.some(item => item.desc);
  return (
    <div className="@container">
      <ul className={cn('gap-2.5', detailed
        ? 'flex flex-wrap'
        : items.length === 8 ? 'grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8' : 'grid grid-cols-[repeat(auto-fit,minmax(min(112px,100%),1fr))]')}>
        {items.map(({ label, href, icon: Icon, desc }) => {
          const tone = TONES[hueForHref(href)];
          return (
            <li key={label} className={cn('min-w-0', detailed && 'grow basis-[45%] @min-[32rem]:basis-[30%] @min-[54rem]:basis-[18%]')}>
              <Link href={href} className={cn('group flex h-full min-h-24 w-full min-w-0 flex-col items-center gap-2 rounded-xl border border-border bg-card px-2 py-3 text-center no-underline shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md', desc ? 'justify-start' : 'justify-center', tone.hover)}>
                <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', tone.text)} aria-hidden><Icon className="size-6" /></span>
                <span className="w-full min-w-0 whitespace-normal [overflow-wrap:anywhere]">
                  <span className="block text-balance text-xs font-semibold leading-tight text-foreground sm:text-[13px]">{label}</span>
                  {desc && <span className="mt-1 hidden text-balance text-xs leading-snug text-muted-foreground @min-[32rem]:block">{desc}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
