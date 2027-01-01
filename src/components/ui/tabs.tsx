import { cn } from '@/lib/utils';

interface TabsProps<T extends string> {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  'aria-label': string;
}

/** Underlined tabs: the views of a page, one at a time. */
export function Tabs<T extends string>({ value, options, onChange, 'aria-label': ariaLabel }: TabsProps<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex gap-5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-9 border-b-2 px-0.5 text-subheadline font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 max-md:h-11',
            value === o.value ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
