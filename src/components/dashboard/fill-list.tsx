'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

interface FillListProps<T> {
  items: readonly T[];
  keyOf: (item: T) => string;
  children: (item: T) => ReactNode;
  /** Minimum height of a row in px; the rows share what is left over. */
  rowHeight: number;
  /** Rows shown even when the widget has no spare height. */
  minRows: number;
}

/** List showing as many rows as its container has room for. */
export function FillList<T>({ items, keyOf, children, rowHeight, minRows }: FillListProps<T>) {
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setHeight(el.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const room = Math.max(minRows, Math.floor(height / rowHeight));
  return (
    <div ref={box} className="relative mb-2 flex-1" style={{ minHeight: Math.min(items.length, minRows) * rowHeight }}>
      {/* Out of the flow: the rows never push the height they are measured from. */}
      <ul className="absolute inset-0">
        {items.slice(0, room).map((item) => (
          <li key={keyOf(item)} className="flex items-center" style={{ height: items.length >= room && height ? height / room : rowHeight }}>
            {children(item)}
          </li>
        ))}
      </ul>
    </div>
  );
}
