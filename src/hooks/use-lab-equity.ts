'use client';

import { useEffect, useRef, useState } from 'react';
import type { LabPlan } from '@/lib/lab/analysis';
import { runJob, type LabResult } from '@/lib/lab/engine';

const DEBOUNCE_MS = 140;

/** Runs a plan in a worker; a newer plan interrupts the one being computed. Returns the last finished one. */
export function useLabEquity(plan: LabPlan | null) {
  const [done, setDone] = useState<{ plan: LabPlan; results: LabResult[] } | null>(null);
  const worker = useRef<Worker | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!plan) return;
    let current = true;
    const finish = (results: LabResult[]) => {
      busy.current = false;
      if (current) setDone({ plan, results });
    };
    const timer = setTimeout(() => {
      if (busy.current) {
        worker.current?.terminate();
        worker.current = null;
      }
      const runHere = () => {
        worker.current = null;
        if (current) finish(plan.jobs.map(runJob));
      };
      try {
        worker.current ??= new Worker(new URL('../lib/lab/worker.ts', import.meta.url), { type: 'module' });
        worker.current.onmessage = (event: MessageEvent<{ results: LabResult[] }>) => finish(event.data.results);
        worker.current.onerror = runHere;
        busy.current = true;
        worker.current.postMessage({ jobs: plan.jobs });
      } catch {
        runHere();
      }
    }, DEBOUNCE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [plan]);

  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
      busy.current = false;
    },
    [],
  );

  return done;
}
