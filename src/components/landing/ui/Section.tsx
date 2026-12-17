import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type SectionProps = ComponentPropsWithoutRef<'section'> & {
  /** Narrower measure for text-led sections such as the FAQ. */
  width?: 'default' | 'narrow';
};

/** Page-width landing section with the shared gutter and vertical rhythm. */
export function Section({ width = 'default', className, children, ...props }: SectionProps) {
  return (
    <section
      className={cn(
        'mx-auto w-full scroll-mt-24 px-6 py-14 md:py-20 lg:px-12',
        width === 'narrow' ? 'max-w-4xl' : 'max-w-7xl',
        className,
      )}
      {...props}
    >
      {children}
    </section>
  );
}

type SectionHeaderProps = {
  eyebrow: string;
  title: ReactNode;
  /** Trailing words of the title rendered in the blue accent treatment. */
  highlight?: string;
  description?: ReactNode;
  align?: 'center' | 'left';
  className?: string;
};

export function SectionHeader({
  eyebrow,
  title,
  highlight,
  description,
  align = 'center',
  className,
}: SectionHeaderProps) {
  const centered = align === 'center';

  return (
    <header
      className={cn(
        'mb-8 flex max-w-3xl flex-col gap-4 md:mb-11',
        centered ? 'mx-auto items-center text-center' : 'mx-auto items-center text-center lg:mx-0 lg:items-start lg:text-left',
        className,
      )}
    >
      <Eyebrow centered={centered}>{eyebrow}</Eyebrow>
      <h2 className="font-heading text-[clamp(2rem,3.6vw,3rem)] leading-[1.16] font-bold tracking-[-0.035em] text-balance text-foreground">
        {title}
        {highlight && (
          <>
            {' '}
            <span className="text-primary">{highlight}</span>
          </>
        )}
      </h2>
      {description && (
        <p className="max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">{description}</p>
      )}
    </header>
  );
}

type EyebrowProps = {
  children: ReactNode;
  /** Draw the hairline rule on both sides (centred headers) or only before the text. */
  centered?: boolean;
  /** Replaces the leading rule, e.g. an icon. */
  leading?: ReactNode;
  className?: string;
};

/** Small uppercase kicker that sits above a heading. */
export function Eyebrow({ children, centered = false, leading, className }: EyebrowProps) {
  const rule = <span aria-hidden className="h-1 w-6 rounded-full bg-emerald-500" />;
  return (
    <span className={cn('inline-flex items-center gap-3 text-xs font-bold tracking-[0.13em] text-primary uppercase', className)}>
      {leading ?? rule}
      {children}
      {centered && !leading && rule}
    </span>
  );
}
