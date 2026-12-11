import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** "‹ 2 / 13 ›" page stepper. */
export function Pagination({
  page,
  pageCount,
  onChange,
  className,
}: {
  /** Zero-based. */
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  className?: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <div className={cn('flex items-center gap-1 text-footnote text-muted-foreground', className)}>
      <Button variant="ghost" size="icon-sm" disabled={page === 0} onClick={() => onChange(page - 1)} aria-label="Page précédente">
        <ChevronLeft />
      </Button>
      <span className="min-w-[3.5rem] text-center tabular-nums">
        {page + 1} / {pageCount}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={page >= pageCount - 1}
        onClick={() => onChange(page + 1)}
        aria-label="Page suivante"
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
