import React from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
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
    <Link href={href} className="group block no-underline">
      <div
        className={cn(
          'flex h-full flex-col rounded-2xl p-3.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-4',
          'border border-border/60 bg-card/90 hover:border-primary/50'
        )}
      >
        <div className="flex items-start justify-between">
          <div
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-lg sm:h-9 sm:w-9',
              tone ? TONE_BG[tone] : alert ? 'bg-destructive/15 text-destructive' : hue ? TONES[hue].tile : 'bg-primary/12 text-primary'
            )}
          >
            {icon}
          </div>
          <ArrowUpRight size={14} className={cn('opacity-0 transition-opacity duration-200 group-hover:opacity-100', 'text-muted-foreground')} />
        </div>
        <div className={cn('mt-3 text-xl font-bold leading-none tracking-tight sm:text-2xl', 'text-foreground')}>{value}</div>
        <div className={cn('mt-1.5 text-xs font-medium sm:text-xs', 'text-muted-foreground')}>{title}</div>
      </div>
    </Link>
  );
}
