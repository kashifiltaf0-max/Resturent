'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from './api';

export interface ResourceState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => Promise<void>;
}

/**
 * Loads a resource and exposes the three states every screen must handle: loading, error, data.
 *
 * Same contract as the management app's hook, so a screen reads the same in both surfaces.
 *
 * `load` is read through a ref so callers can pass an inline arrow function without re-fetching on
 * every render; the fetch is driven by the explicit `deps` the caller supplies.
 */
export function useResource<T>(
  load: () => Promise<T>,
  deps: readonly unknown[] = [],
): ResourceState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const run = useCallback(async (): Promise<void> => {
    try {
      const result = await loadRef.current();
      setData(result);
      setError(null);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Something went wrong. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // `run` yields before touching state, so this is not a synchronous update during the effect.
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const reload = useCallback(async (): Promise<void> => {
    setLoading(true);
    await run();
  }, [run]);

  return { data, error, loading, reload };
}
