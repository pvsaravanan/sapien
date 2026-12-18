"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** View state fed by overlapping requests (polls, POSTs): a response is applied only if
 *  no request that started after it has already been applied, so a slow, stale poll can
 *  never roll the screen back. */
export function useLatestView<T>() {
  const [view, setView] = useState<T | null>(null);
  const started = useRef(0);
  const applied = useRef(0);
  const track = useCallback(async (request: Promise<T>): Promise<T> => {
    const n = ++started.current;
    const v = await request;
    if (n > applied.current) {
      applied.current = n;
      setView(v);
    }
    return v;
  }, []);
  return [view, track] as const;
}

/** Call `fn` every `ms` while `enabled`, waiting for each call to finish before
 *  scheduling the next, so requests never pile up on a slow server. */
export function usePoll(fn: () => Promise<unknown>, ms: number, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await fn().catch(() => {});
      if (!stopped) timer = setTimeout(tick, ms);
    };
    timer = setTimeout(tick, ms);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [fn, ms, enabled]);
}
