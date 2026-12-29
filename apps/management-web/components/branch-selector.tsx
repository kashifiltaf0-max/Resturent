'use client';

import type { BranchListResponse } from '@restaurant-os/contracts';
import { Select } from '@restaurant-os/ui';
import { useEffect, useState } from 'react';

import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';

const STORAGE_KEY = 'servemind.branch';

/**
 * Branch selector (screen 10).
 *
 * M1 has no branch-scoped business data yet, so the selection is remembered locally and shown as
 * context. When order and report modules arrive they read the same key, which keeps one definition
 * of "the branch the user is looking at".
 */
export function BranchSelector() {
  const { activeOrganizationId } = useAuth();
  const [branches, setBranches] = useState<BranchListResponse['data']>([]);
  const [selected, setSelected] = useState<string>('');

  useEffect(() => {
    if (!activeOrganizationId) return;
    let cancelled = false;

    void api
      .get<BranchListResponse>('/branches')
      .then((result) => {
        if (cancelled) return;
        setBranches(result.data);
        const stored = window.localStorage.getItem(STORAGE_KEY);
        const initial =
          stored && result.data.some((branch) => branch.id === stored)
            ? stored
            : (result.data[0]?.id ?? '');
        setSelected(initial);
      })
      .catch(() => {
        if (!cancelled) setBranches([]);
      });

    return () => {
      cancelled = true;
    };
  }, [activeOrganizationId]);

  if (branches.length === 0) {
    return (
      <span className="hidden text-caption text-content-muted sm:inline">No branches yet</span>
    );
  }

  return (
    <label className="flex items-center gap-2">
      <span className="hidden text-caption text-content-muted sm:inline">Branch</span>
      <Select
        aria-label="Active branch"
        className="h-9 w-48 text-body-sm"
        value={selected}
        onChange={(event) => {
          setSelected(event.target.value);
          window.localStorage.setItem(STORAGE_KEY, event.target.value);
        }}
      >
        {branches.map((branch) => (
          <option key={branch.id} value={branch.id}>
            {branch.name} ({branch.code})
          </option>
        ))}
      </Select>
    </label>
  );
}
