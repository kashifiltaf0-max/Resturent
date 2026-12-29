'use client';

import type { TransactionListResponse } from '@restaurant-os/contracts';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@restaurant-os/ui';
import Link from 'next/link';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { EmptyState, StatTile, money } from '@/components/ui-bits';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

/**
 * Sales transactions: the append-only ledger, as a list.
 *
 * This is not a summary of the payments — it *is* the record. Every row is a fact from a provider, a
 * drawer or a manager's decision, and there is no edit or delete endpoint anywhere that could change
 * one. When a total here disagrees with a payment's status, the reconciliation on the closing report
 * says so; nothing quietly rewrites either side.
 */
export default function TransactionsPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();

  const [methodCode, setMethodCode] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState({ methodCode: '', from: '', to: '' });

  const query = new URLSearchParams({ branchId: branchId ?? '', limit: '100' });
  if (applied.methodCode) query.set('methodCode', applied.methodCode);
  if (applied.from) query.set('from', `${applied.from}T00:00:00.000Z`);
  if (applied.to) query.set('to', `${applied.to}T23:59:59.999Z`);

  const ledger = useResource<TransactionListResponse>(
    () => api.get<TransactionListResponse>(`/transactions?${query.toString()}`),
    [branchId, applied.methodCode, applied.from, applied.to],
  );

  if (!can('report.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot read the ledger. Ask for the report.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const data = ledger.data;

  return (
    <div>
      <PageHeader
        title="Sales transactions"
        description="Every capture, refund and authorisation, newest first. Append-only: nothing here can be edited."
        actions={
          <div className="flex items-center gap-2">
            <Link href="/app/pos" className="text-caption underline">
              Back to the till
            </Link>
            <Link href="/app/pos/closing" className="text-caption underline">
              Closing report
            </Link>
          </div>
        }
      />

      <ResourceState
        loading={ledger.loading || contextLoading}
        error={ledger.error ?? contextError}
      >
        {data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile label="Entries" value={data.summary.count} />
              <StatTile
                label="Captured"
                value={money(data.summary.captured, data.summary.currency)}
              />
              <StatTile
                label="Refunded"
                value={money(data.summary.refunded, data.summary.currency)}
              />
              <StatTile label="Net" value={money(data.summary.net, data.summary.currency)} />
            </div>

            <Card className="mt-4">
              <CardHeader>
                <CardTitle>Filter</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1 text-body-sm">
                    Method
                    <select
                      className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                      value={methodCode}
                      onChange={(event) => setMethodCode(event.target.value)}
                    >
                      <option value="">All</option>
                      <option value="cash">Cash</option>
                      <option value="card_terminal">Card terminal</option>
                      <option value="card_online">Card online</option>
                      <option value="wallet">Wallet</option>
                      <option value="bank_transfer">Bank transfer</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-body-sm">
                    From
                    <input
                      type="date"
                      className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                      value={from}
                      onChange={(event) => setFrom(event.target.value)}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-body-sm">
                    To
                    <input
                      type="date"
                      className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                      value={to}
                      onChange={(event) => setTo(event.target.value)}
                    />
                  </label>
                  <Button variant="secondary" onClick={() => setApplied({ methodCode, from, to })}>
                    Apply
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setMethodCode('');
                      setFrom('');
                      setTo('');
                      setApplied({ methodCode: '', from: '', to: '' });
                    }}
                  >
                    Clear
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="mt-4">
              <CardHeader>
                <CardTitle>The ledger</CardTitle>
              </CardHeader>
              <CardContent>
                {data.data.length === 0 ? (
                  <EmptyState title="Nothing in this range">
                    Take a payment and its capture appears here immediately.
                  </EmptyState>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-body-sm">
                      <thead>
                        <tr className="text-left text-caption uppercase tracking-wide text-content-muted">
                          <th className="pb-2">When</th>
                          <th className="pb-2">Bill</th>
                          <th className="pb-2">Type</th>
                          <th className="pb-2">Status</th>
                          <th className="pb-2">Source</th>
                          <th className="pb-2">Provider</th>
                          <th className="pb-2 text-right">Amount</th>
                          <th className="pb-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {data.data.map((row) => (
                          <tr key={row.id} className="border-t border-border-subtle">
                            <td className="py-2 tabular-nums text-caption">
                              {new Date(row.occurredAt).toLocaleString()}
                            </td>
                            <td className="py-2">{row.billNumber}</td>
                            <td className="py-2">
                              <Badge
                                tone={
                                  row.type === 'refund'
                                    ? 'warning'
                                    : row.type === 'capture'
                                      ? 'success'
                                      : 'neutral'
                                }
                              >
                                {row.type}
                              </Badge>
                            </td>
                            <td className="py-2 text-caption">{row.status}</td>
                            <td className="py-2 text-caption">{row.source}</td>
                            <td className="py-2 text-caption">{row.provider ?? '—'}</td>
                            <td className="py-2 text-right tabular-nums">
                              {money(row.amount, row.currency)}
                            </td>
                            <td className="py-2 text-right">
                              <Link
                                href={`/app/pos/payments/${row.paymentId}`}
                                className="text-caption text-ember-600 underline"
                              >
                                Payment
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {data.page.hasMore ? (
                  <p className="mt-3 text-caption text-content-muted">
                    Showing the first {data.page.limit} entries. Narrow the range to see older ones.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </>
        ) : null}
      </ResourceState>
    </div>
  );
}
