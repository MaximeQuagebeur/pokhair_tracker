import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Content unavailable: says why the view is empty and what to do about it. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  /** Actions. */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <Icon className="mb-3 size-11 text-tertiary" strokeWidth={1.5} aria-hidden />
      <h2 className="text-title-3">{title}</h2>
      {description && <p className="mt-1.5 max-w-sm text-subheadline text-muted-foreground">{description}</p>}
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}
