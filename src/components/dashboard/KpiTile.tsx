import React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { TONES, type Hue } from '@/components/ui/tones';

/**
 * `amber` is the deliberate middle ground between the neutral surface and
 * `red`. A tile that flags work still to do — marks not yet entered — needs to
 * stand out without reading as an emergency; red on an ordinary backlog is what
 * made the old dashboard alarming to open.
 */
type Tone = 'blue' | 'green' | 'purple' | 'amber' | 'red';

interface KpiTileProps {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  href: string;
  /** Tint the icon chip with the destructive color to flag an alert metric. */
  alert?: boolean;
  /** Use a coloured icon on a neutral surface. */
  tone?: Tone;
  /** Colour of the icon chip on a neutral tile (ignored with `tone`). */
  hue?: Hue;
}

const TONE_BG: Record<Tone, string> = {
  blue: 'bg-blue-100 text-blue-700',
  green: 'bg-green-100 text-green-700',
  purple: 'bg-violet-100 text-violet-700',
  amber: 'bg-amber-100 text-amber-700',
  red: 'bg-red-100 text-red-700',
};

export default function KpiTile({ title, value, icon, href, alert = false, tone, hue }: KpiTileProps) {
  return (
    <Link href={href} className="flex min-w-0 items-center gap-3 bg-card p-3 no-underline transition-colors hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:p-4">
      <span aria-hidden className={cn('grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-5',
        tone ? TONE_BG[tone] : alert ? 'bg-destructive/15 text-destructive' : hue ? TONES[hue].tile : 'bg-primary/10 text-primary')}>
        {icon}
      </span>
      <span className="min-w-0">
        <strong className="block text-xl tracking-tight text-foreground tabular-nums sm:text-2xl">{value}</strong>
        <span className="block text-xs font-medium text-muted-foreground sm:text-sm">{title}</span>
      </span>
    </Link>
  );
}
