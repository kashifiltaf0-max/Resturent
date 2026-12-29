'use client';

import type { PreparationStage } from '@restaurant-os/contracts';
import { Badge, Button } from '@restaurant-os/ui';

import { PageHeader } from '@/components/app-shell';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { EmptyState, Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

/**
 * Preparation status: what the kitchen promised against what actually happened.
 *
 * Variance is the honest number — a station that finishes two minutes early every night has an
 * estimate that is too generous, and one that runs eight minutes over is telling you something about
 * the pass that no amount of coaching fixes. The table is ordered worst first.
 */
export default function PreparationPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();
  const stages = useResource<{ data: PreparationStage[] }>(
    () => api.get<{ data: PreparationStage[] }>(`/operations/branch/${branchId}/preparation`),
    [branchId],
  );

  if (!can('kitchen.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot see prep times. Ask for the kitchen.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const rows = [...(stages.data?.data ?? [])].sort(
    (left, right) => right.varianceMinutes - left.varianceMinutes,
  );
  const over = rows.filter((row) => row.varianceMinutes > 0).length;

  return (
    <div>
      <PageHeader
        title="Preparation status"
        description="Every ticket against the time it promised. Worst variance first."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void stages.reload()}>
            Refresh
          </Button>
        }
      />

      <Result error={stages.error ?? contextError ?? undefined} />

      <div className="mt-4 flex flex-wrap gap-2">
        <Badge tone={over > 0 ? 'warning' : 'success'}>
          {over > 0 ? `${over} ticket${over === 1 ? '' : 's'} over estimate` : 'Everything on time'}
        </Badge>
        <Badge tone="neutral">{rows.length} tickets in view</Badge>
      </div>

      <div className="mt-6">
        <ResourceState
          loading={stages.loading || contextLoading}
          error={stages.error ?? contextError}
        >
          {rows.length === 0 ? (
            <EmptyState title="Nothing cooking">
              Prep times appear once orders are accepted and tickets are started.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border-subtle">
              <table className="w-full min-w-[640px] border-collapse text-body-sm">
                <thead className="bg-surface-sunken text-left text-caption text-content-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Order</th>
                    <th className="px-3 py-2 font-medium">Station</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Estimate</th>
                    <th className="px-3 py-2 text-right font-medium">Actual</th>
                    <th className="px-3 py-2 text-right font-medium">Variance</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.ticketId} className="border-t border-border-subtle">
                      <td className="px-3 py-2">
                        #{row.orderNumber} · {row.tableName}
                      </td>
                      <td className="px-3 py-2">{row.stationName}</td>
                      <td className="px-3 py-2">
                        <Badge
                          tone={
                            row.status === 'ready'
                              ? 'success'
                              : row.status === 'in_progress'
                                ? 'info'
                                : 'neutral'
                          }
                        >
                          {row.status.replace('_', ' ')}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {row.estimateMinutes} min
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {row.elapsedMinutes} min
                      </td>
                      <td
                        className={`px-3 py-2 text-right tabular-nums ${
                          row.varianceMinutes > 0
                            ? 'text-intent-danger-fg'
                            : 'text-intent-success-fg'
                        }`}
                      >
                        {row.varianceMinutes > 0 ? `+${row.varianceMinutes}` : row.varianceMinutes}{' '}
                        min
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ResourceState>
      </div>
    </div>
  );
}
