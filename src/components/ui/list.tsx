import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Inset grouped list (iOS): rows on a rounded card, separators inset after the leading accessory. */
export function List({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cn('overflow-hidden rounded-2xl bg-card shadow-card dark:shadow-none', className)}>{children}</ul>;
}

/** Titled group of rows, with an optional footer note. */
export function ListSection({
  title,
  footer,
  action,
  children,
  className,
}: {
  title?: ReactNode;
  footer?: ReactNode;
  /** Trailing item of the header (e.g. an Edit button). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('flex flex-col gap-1.5', className)}>
      {(title || action) && (
        <div className="flex min-h-7 items-end justify-between gap-3 px-4">
          {title && <h2 className="text-footnote font-semibold text-muted-foreground">{title}</h2>}
          {action}
        </div>
      )}
      {children}
      {footer && <div className="px-4 text-footnote leading-snug text-muted-foreground [overflow-wrap:anywhere]">{footer}</div>}
    </section>
  );
}

interface ListRowProps {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  /** Disclosure chevron: the row opens a detail view. */
  chevron?: boolean;
  href?: string;
  onClick?: () => void;
  selected?: boolean;
  disabled?: boolean;
  /** Left offset of the separator (default: past a 2.25rem leading accessory). */
  separatorInset?: 'none' | 'text' | 'leading';
  className?: string;
}

export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  chevron,
  href,
  onClick,
  selected,
  disabled,
  separatorInset = leading ? 'leading' : 'text',
  className,
}: ListRowProps) {
  const content = (
    <>
      {leading && <span className="flex shrink-0 items-center">{leading}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body">{title}</span>
        {subtitle && <span className="mt-0.5 block truncate text-footnote text-muted-foreground">{subtitle}</span>}
      </span>
      {trailing && <span className="flex shrink-0 items-center gap-2 text-muted-foreground">{trailing}</span>}
      {chevron && <ChevronRight className="size-4 shrink-0 text-tertiary" strokeWidth={2.5} />}
    </>
  );
  const rowClass = cn(
    'relative flex w-full min-h-11 items-center gap-3 px-4 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-primary/40',
    (href || onClick) && !disabled && 'active:bg-fill-tertiary md:hover:bg-fill-quaternary',
    selected && 'bg-primary/10',
    disabled && 'opacity-40',
    className,
  );
  return (
    <li
      className={cn(
        'relative after:absolute after:bottom-0 after:right-0 after:h-px after:bg-separator last:after:hidden',
        separatorInset === 'none' ? 'after:left-0' : separatorInset === 'text' ? 'after:left-4' : 'after:left-16',
      )}
    >
      {href ? (
        <Link href={href} className={rowClass}>
          {content}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} disabled={disabled} className={rowClass}>
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
    </li>
  );
}
