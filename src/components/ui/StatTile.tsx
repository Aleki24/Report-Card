import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TONES, type Hue } from './tones';

export type StatTone = 'default' | 'good' | 'warn' | 'bad';

const VALUE_TONE: Record<StatTone, string> = {
  default: 'text-foreground',
  good: 'text-emerald-600 dark:text-emerald-400',
  warn: 'text-amber-600 dark:text-amber-400',
  bad: 'text-destructive',
};

/** Icon colour when none is given: the figure's own tone, else neutral blue. */
const TONE_HUE: Record<StatTone, Hue> = { default: 'blue', good: 'emerald', warn: 'amber', bad: 'rose' };

interface StatTileProps {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: StatTone;
  /** Colour of the icon chip; defaults to the tone's colour. */
  hue?: Hue;
  className?: string;
}

/** A labelled figure: the KPI tile used across dashboards, profiles and reports. */
export function StatTile({ icon: Icon, label, value, hint, tone = 'default', hue, className }: StatTileProps) {
  return (
    <div className={cn('grid min-w-0 grid-cols-[auto_minmax(0,1fr)] content-center items-center gap-x-2 gap-y-0.5 rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4', className)}>
      <span className="contents text-sm font-medium text-muted-foreground">
        <span className={cn('row-span-2 flex size-8 shrink-0 items-center justify-center rounded-xl sm:size-10', TONES[hue ?? TONE_HUE[tone]].tile)} aria-hidden>
          <Icon className="size-5" />
        </span>
        <span className="leading-tight">{label}</span>
      </span>
      <span className={cn('min-w-0 break-words text-xl font-bold leading-tight tracking-tight tabular-nums sm:text-2xl', VALUE_TONE[tone])}>{value}</span>
      {hint && <span className="col-span-2 text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}
