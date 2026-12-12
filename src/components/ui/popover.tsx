'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronsUpDown } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useEscapeLayer } from '@/hooks/use-escape-layer';
import { MOBILE_QUERY } from '@/hooks/use-is-mobile';
import { cn } from '@/lib/utils';

const GAP = 6;
const MARGIN = 8;

interface PopoverProps {
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Title of the sheet that replaces the popover on phones. */
  title: string;
  children: ReactNode;
  align?: 'start' | 'end';
  className?: string;
}

/**
 * Transient panel anchored to its trigger, closed by a press outside or Escape. Phones get a bottom sheet instead
 * (the HIG avoid popovers in compact widths).
 */
export function Popover(props: PopoverProps) {
  // Popovers only open after an interaction, so the viewport is known.
  const [compact] = useState(() => window.matchMedia(MOBILE_QUERY).matches);
  if (compact) {
    return (
      <Dialog title={props.title} onClose={props.onClose}>
        {props.children}
      </Dialog>
    );
  }
  return <AnchoredPanel {...props} />;
}

function AnchoredPanel({ anchorRef, onClose, title, children, align = 'start', className }: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ style: CSSProperties; above: boolean } | null>(null);

  const place = useCallback(() => {
    const anchor = anchorRef.current;
    const el = panel.current;
    if (!anchor || !el) return;
    const rect = anchor.getBoundingClientRect();
    const width = el.offsetWidth;
    const below = window.innerHeight - rect.bottom - GAP - MARGIN;
    const room = rect.top - GAP - MARGIN;
    const above = el.scrollHeight > below && room > below;
    const left = Math.min(Math.max(align === 'end' ? rect.right - width : rect.left, MARGIN), window.innerWidth - width - MARGIN);
    setPosition({
      above,
      style: above
        ? { left, bottom: window.innerHeight - rect.top + GAP, maxHeight: room }
        : { left, top: rect.bottom + GAP, maxHeight: below },
    });
  }, [anchorRef, align]);

  useLayoutEffect(place, [place]);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const observer = new ResizeObserver(place);
    observer.observe(el);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [place]);

  useEscapeLayer(() => {
    onClose();
    anchorRef.current?.focus({ preventScroll: true });
  });

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (panel.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('pointerdown', onPointer, true);
    return () => document.removeEventListener('pointerdown', onPointer, true);
  }, [anchorRef, onClose]);

  // Focus moves into the panel, and back to the trigger when it closes (unless it went elsewhere on purpose).
  useEffect(() => {
    const el = panel.current;
    const target = el?.querySelector<HTMLElement>('[data-autofocus]') ?? el;
    target?.focus({ preventScroll: true });
    const anchor = anchorRef.current;
    return () => {
      if (!document.activeElement || document.activeElement === document.body) anchor?.focus({ preventScroll: true });
    };
  }, [anchorRef]);

  return createPortal(
    <div
      ref={panel}
      data-dialog
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      // Measured before being placed: transparent rather than `visibility: hidden`, which would refuse the focus.
      style={position?.style ?? { opacity: 0, pointerEvents: 'none', top: 0, left: 0 }}
      className={cn(
        'glass-panel fixed z-[70] overflow-y-auto overscroll-contain rounded-xl text-foreground outline-none animate-pop-in',
        position?.above ? 'origin-bottom' : 'origin-top',
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}

export interface MenuOption<T extends string> {
  value: T;
  label: string;
  /** Text of the trigger when this option is selected. */
  short?: string;
  icon?: ReactNode;
  /** Secondary text on the trailing side (e.g. a count). */
  detail?: string;
}

interface MenuListProps<T extends string> {
  label: string;
  options: readonly MenuOption<T>[];
  value: T;
  onSelect: (value: T) => void;
}

/** Single-choice menu: checkmark on the selection, arrow keys / hover move the highlight. */
export function MenuList<T extends string>({ label, options, value, onSelect }: MenuListProps<T>) {
  const list = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const selected = Math.max(
      options.findIndex((o) => o.value === value),
      0,
    );
    let next: number;
    if (e.key === 'ArrowDown') next = current < 0 ? selected : Math.min(current + 1, items.length - 1);
    else if (e.key === 'ArrowUp') next = current < 0 ? selected : Math.max(current - 1, 0);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    else return;
    e.preventDefault();
    items[next]?.focus();
  };

  return (
    <div
      ref={list}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      data-autofocus
      onKeyDown={onKeyDown}
      className="flex min-w-[13rem] flex-col p-1.5 outline-none max-md:min-w-0 max-md:overflow-hidden max-md:rounded-xl max-md:bg-fill-quaternary max-md:p-0"
    >
      {options.map((o) => {
        const checked = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="menuitemradio"
            aria-checked={checked}
            tabIndex={-1}
            onClick={() => onSelect(o.value)}
            onPointerMove={(e) => e.pointerType === 'mouse' && e.currentTarget.focus({ preventScroll: true })}
            className="group flex w-full items-center gap-2 rounded-md py-1 pl-1.5 pr-3 text-left text-callout outline-none focus:bg-primary focus:text-primary-foreground max-md:min-h-11 max-md:gap-3 max-md:rounded-none max-md:border-b max-md:px-4 max-md:last:border-0 max-md:focus:bg-fill-tertiary max-md:focus:text-foreground"
          >
            <Check
              strokeWidth={3}
              className={cn(
                'size-3.5 shrink-0 max-md:order-last max-md:size-[18px] max-md:text-primary',
                checked ? 'opacity-100' : 'opacity-0',
              )}
            />
            {o.icon}
            <span className="min-w-0 flex-1 truncate">{o.label}</span>
            {o.detail && (
              <span className="shrink-0 text-footnote tabular-nums text-muted-foreground group-focus:text-primary-foreground/80 max-md:group-focus:text-muted-foreground">
                {o.detail}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface PopUpButtonProps<T extends string> {
  /** Accessible name and title of the phone sheet. */
  label: string;
  value: T;
  options: readonly MenuOption<T>[];
  onChange: (value: T) => void;
  /** Visible text before the selection (e.g. "Trier par"). */
  prefix?: string;
  variant?: 'gray' | 'plain' | 'ghost';
  size?: 'sm' | 'md';
  align?: 'start' | 'end';
  disabled?: boolean;
  className?: string;
}

/** Pop-up button: shows the current choice, opens a menu of mutually exclusive options. */
export function PopUpButton<T extends string>({
  label,
  value,
  options,
  onChange,
  prefix,
  variant = 'gray',
  size = 'md',
  align = 'start',
  disabled,
  className,
}: PopUpButtonProps<T>) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = options.find((o) => o.value === value);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label} : ${selected?.label ?? ''}`}
        title={label}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(buttonVariants({ variant, size }), 'min-w-0 gap-1 pr-2', open && 'bg-fill-secondary', className)}
      >
        {prefix && <span className="text-muted-foreground">{prefix}</span>}
        {selected?.icon}
        <span className="truncate">{selected?.short ?? selected?.label}</span>
        <ChevronsUpDown className="!size-3.5 opacity-50" />
      </button>
      {open && (
        <Popover anchorRef={trigger} title={label} align={align} onClose={close}>
          <MenuList
            label={label}
            options={options}
            value={value}
            onSelect={(v) => {
              onChange(v);
              close();
            }}
          />
        </Popover>
      )}
    </>
  );
}

export interface MenuAction {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

interface ActionMenuProps {
  /** Accessible name of the trigger and title of the phone sheet. */
  label: string;
  actions: MenuAction[];
  /** Trigger content (defaults to an ellipsis symbol). */
  children: ReactNode;
  className?: string;
  align?: 'start' | 'end';
  /** Optional inline palette, kept in the same menu (no cascading popover). */
  palette?: { colors: string[]; value?: string; onChange: (color: string) => void };
}

/** Pull-down button: a menu of actions (More menu). */
export function ActionMenu({ label, actions, children, className, align = 'end', palette }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((o) => !o)}
        className={cn(buttonVariants({ variant: 'gray', size: 'icon' }), open && 'bg-fill-secondary', className)}
      >
        {children}
      </button>
      {open && (
        <Popover anchorRef={trigger} title={label} align={align} onClose={close}>
          <div
            role="menu"
            aria-label={label}
            tabIndex={-1}
            data-autofocus
            className="flex min-w-[14rem] flex-col p-1.5 outline-none max-md:min-w-0 max-md:overflow-hidden max-md:rounded-xl max-md:bg-fill-quaternary max-md:p-0"
          >
            {palette && (
              <div className="mb-1 flex flex-wrap gap-2 border-b px-2.5 py-2" aria-label="Couleurs">
                {palette.colors.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Couleur ${color}`}
                    aria-pressed={palette.value === color}
                    onClick={() => {
                      palette.onChange(color);
                      close();
                    }}
                    className={cn(
                      'flex size-6 items-center justify-center rounded-md ring-offset-2 ring-offset-elevated transition hover:scale-110 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40',
                      palette.value === color && 'ring-2 ring-foreground',
                    )}
                    style={{ backgroundColor: color }}
                  >
                    {palette.value === color && <Check className="size-3.5 text-white" strokeWidth={3} />}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Couleur héritée"
                  aria-pressed={!palette.value}
                  onClick={() => {
                    palette.onChange('');
                    close();
                  }}
                  className={cn('flex size-6 items-center justify-center rounded-md border border-dashed border-muted-foreground text-caption text-muted-foreground', !palette.value && 'ring-2 ring-foreground ring-offset-2 ring-offset-elevated')}
                >
                  ×
                </button>
              </div>
            )}
            {actions.map((a) => (
              <button
                key={a.label}
                type="button"
                role="menuitem"
                disabled={a.disabled}
                onClick={() => {
                  close();
                  a.onSelect();
                }}
                onPointerMove={(e) => e.pointerType === 'mouse' && e.currentTarget.focus({ preventScroll: true })}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-callout outline-none focus:bg-primary focus:text-primary-foreground disabled:opacity-40 max-md:min-h-11 max-md:justify-between max-md:rounded-none max-md:border-b max-md:px-4 max-md:last:border-0 max-md:focus:bg-fill-tertiary max-md:focus:text-current [&_svg]:size-4 [&_svg]:shrink-0 max-md:[&_svg]:order-last max-md:[&_svg]:size-5',
                  a.destructive && 'text-negative',
                )}
              >
                {a.icon}
                <span className="truncate">{a.label}</span>
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}
