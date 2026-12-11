'use client';

import { useEffect, useRef } from 'react';

/**
 * Escape closes the top-most transient layer only (popover over a sheet over the replayer). Each layer registers
 * here instead of listening to Escape itself.
 */
const stack: (() => void)[] = [];

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !stack.length) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  stack[stack.length - 1]();
}

function pushLayer(close: () => void) {
  if (!stack.length) window.addEventListener('keydown', onKeyDown, true);
  stack.push(close);
  return () => {
    const index = stack.lastIndexOf(close);
    if (index >= 0) stack.splice(index, 1);
    if (!stack.length) window.removeEventListener('keydown', onKeyDown, true);
  };
}

/** Registers a layer closed by Escape while `active`. */
export function useEscapeLayer(onEscape: () => void, active = true) {
  const latest = useRef(onEscape);
  useEffect(() => {
    latest.current = onEscape;
  });
  useEffect(() => {
    if (!active) return;
    return pushLayer(() => latest.current());
  }, [active]);
}
