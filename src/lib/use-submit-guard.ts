"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface SubmitGuard {
  /** True while an async action started via `run` is still in flight. */
  isSubmitting: boolean;
  /**
   * Synchronously guards an async action so rapid double-clicks cannot invoke `fn` twice
   * before React re-renders the disabled state. Releases the guard in `finally` on both
   * success and failure. Safe under React StrictMode double-mount.
   */
  run: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
}

export function useSubmitGuard(): SubmitGuard {
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (inFlightRef.current) {
      return undefined;
    }

    inFlightRef.current = true;
    if (mountedRef.current) {
      setIsSubmitting(true);
    }

    try {
      return await fn();
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setIsSubmitting(false);
      }
    }
  }, []);

  return { isSubmitting, run };
}
