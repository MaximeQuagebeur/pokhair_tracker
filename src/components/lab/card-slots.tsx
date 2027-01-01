'use client';

import { useCallback, useRef, useState } from 'react';
import { SUIT_COLORS } from '@/components/hands/PlayingCard';
import { Button } from '@/components/ui/button';
import { Popover } from '@/components/ui/popover';
import { cardToString, prettyCard, SUIT_SYMBOLS } from '@/lib/poker/cards';
import { cn } from '@/lib/utils';

/** Suits of the picker, as card codes (c d h s = 0..3). */
const SUIT_ROWS = [3, 2, 1, 0];

interface CardSlotsProps {
  /** Title of the picker ("Main", "Flop"). */
  label: string;
  cards: readonly (number | null)[];
  /** Cards taken elsewhere. */
  used: ReadonlySet<number>;
  onChange: (index: number, card: number | null) => void;
  disabled?: boolean;
  /** Opens the picker as soon as the slots appear. */
  autoOpen?: boolean;
}

function CardTile({ card, active }: { card: number | null; active: boolean }) {
  const token = card === null ? null : cardToString(card);
  return (
    <span
      className={cn(
        'relative flex h-[46px] w-[34px] items-center justify-center rounded-md text-callout font-semibold transition-shadow max-md:h-[50px] max-md:w-[38px]',
        token ? 'text-white ring-1 ring-inset ring-white/15' : 'border border-dashed border-separator-strong bg-fill-quaternary text-tertiary',
        active && 'outline outline-2 outline-primary',
      )}
      style={token ? { backgroundColor: SUIT_COLORS[token[1]] } : undefined}
    >
      {token ? (
        <>
          <span className="absolute left-1 top-1 text-[15px] font-bold leading-none">{token[0]}</span>
          <span className="absolute bottom-1 right-1 text-[16px] leading-none">{SUIT_SYMBOLS[token[1]]}</span>
        </>
      ) : (
        '?'
      )}
    </span>
  );
}

/** Hole cards or board cards of a street; picking a card moves on to the next empty slot. */
export function CardSlots({ label, cards, used, onChange, disabled, autoOpen }: CardSlotsProps) {
  const [active, setActive] = useState<number | null>(autoOpen ? 0 : null);
  const anchor = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setActive(null), []);

  const pick = (card: number) => {
    if (active === null) return;
    onChange(active, card);
    const next = cards.findIndex((c, i) => i !== active && c === null);
    setActive(next >= 0 ? next : null);
  };

  return (
    <>
      <div ref={anchor} className="flex gap-1 outline-none" tabIndex={-1}>
        {cards.map((card, i) => (
          <button
            key={i}
            type="button"
            disabled={disabled}
            onClick={() => setActive(active === i ? null : i)}
            aria-label={`${label}, carte ${i + 1}${card === null ? ' : à choisir' : ` : ${prettyCard(cardToString(card))}`}`}
            className="rounded-md transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-50"
          >
            <CardTile card={card} active={active === i} />
          </button>
        ))}
      </div>
      {active !== null && (
        <Popover anchorRef={anchor} title={`${label} : carte ${active + 1}`} onClose={close} className="p-3">
          <div className="mb-2 flex min-h-7 items-center justify-between gap-2">
            <span className="label-caps">
              {label} · carte {active + 1}
            </span>
            {cards[active] !== null && (
              <Button variant="ghost" size="sm" onClick={() => onChange(active, null)}>
                Retirer
              </Button>
            )}
          </div>
          <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-1 md:w-[468px]">
            {SUIT_ROWS.flatMap((suit) =>
              Array.from({ length: 13 }, (_, i) => {
                const card = (12 - i) * 4 + suit;
                const token = cardToString(card);
                const current = card === cards[active];
                return (
                  <button
                    key={card}
                    type="button"
                    disabled={!current && used.has(card)}
                    onClick={() => pick(card)}
                    aria-label={prettyCard(token)}
                    aria-pressed={current}
                    className={cn(
                      'flex h-11 flex-col items-center justify-center rounded-[5px] text-caption font-bold leading-none text-white ring-1 ring-inset ring-white/15 transition hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-15',
                      current && 'outline outline-2 outline-primary',
                    )}
                    style={{ backgroundColor: SUIT_COLORS[token[1]] }}
                  >
                    {token[0]}
                    <span className="text-[12px]">{SUIT_SYMBOLS[token[1]]}</span>
                  </button>
                );
              }),
            )}
          </div>
        </Popover>
      )}
    </>
  );
}
