'use client';

import { PokerTableReplayer } from '@/components/hands/PokerTableReplayer';
import type { HandRecord } from '@/lib/poker/types';

interface ChartReplayerProps {
  /** Hands of the dashboard filters, in play order. */
  hands: HandRecord[];
  handId: string;
  onSelect: (handId: string) => void;
  onClose: () => void;
}

/** Replayer opened from the performance chart: previous / next steps through the hands behind the chart. */
export function ChartReplayer({ hands, handId, onSelect, onClose }: ChartReplayerProps) {
  const index = hands.findIndex((h) => h.id === handId);
  if (index < 0) return null;

  const randomHand = () => {
    const pool = hands.length > 1 ? hands.filter((h) => h.id !== handId) : hands;
    onSelect(pool[Math.floor(Math.random() * pool.length)].id);
  };

  return (
    <PokerTableReplayer
      hand={hands[index]}
      counter={`${index + 1} / ${hands.length}`}
      onClose={onClose}
      onPrevHand={index > 0 ? () => onSelect(hands[index - 1].id) : undefined}
      onNextHand={index < hands.length - 1 ? () => onSelect(hands[index + 1].id) : undefined}
      onRandomHand={hands.length > 1 ? randomHand : undefined}
    />
  );
}
