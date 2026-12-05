'use client';

import type {
  DailySalesSummary,
  PosDashboard,
  PosShift,
  ReconciliationReport,
} from '@restaurant-os/contracts';
import { Button, Card, CardContent, CardHeader, CardTitle, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { MoneyRow } from '@/components/pos-bits';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { MoneyField, Result, StatTile, money } from '@/components/ui-bits';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

/**
 * The daily closing report.
 *
 * The numbers come from the ledger, not from a nightly job that might not have run: takings are
 * captures, refunds are refunds, and the mix is the same rows grouped by method. The drawer is the only
 * thing a human enters, and the variance is computed by the server so the screen cannot flatter it.
 *
 * The reconciliation block is deliberately visible here. A manager signing off a day should see, on
 * the same page, whether the payment cache still agrees with the ledger.
 */
export default function ClosingPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();

  const dashboard = useResource<PosDashboard>(
    () => api.get<PosDashboard>(`/pos/branch/${branchId}/dashboard`),
    [branchId],
  );
  const summary = useResource<DailySalesSummary>(
    () => api.get<DailySalesSummary>(`/pos/branch/${branchId}/summary`),
    [branchId],
  );
  const reconciliation = useResource<ReconciliationReport>(
    () => api.get<ReconciliationReport>(`/pos/branch/${branchId}/reconciliation`),
    [branchId],
  );

  const [counted, setCounted] = useState('0.0000');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [closed, setClosed] = useState<{ shift: PosShift; summary: DailySalesSummary } | null>(
    null,
  );

  const reloadAll = async () => {
    await Promise.all([dashboard.reload(), summary.reload(), reconciliation.reload()]);
  };

  const closeShift = async () => {
    if (!dashboard.data?.shift) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.post<{ shift: PosShift; summary: DailySalesSummary }>(
        `/pos/shifts/${dashboard.data.shift.id}/close`,
        { countedCash: counted, ...(note ? { note } : {}) },
      );
      setClosed(result);
      setNotice(
        `Shift closed. Variance ${money(result.shift.variance ?? '0.0000', result.summary.currency)}.`,
      );
      await reloadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!can('report.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot read the day’s figures. Ask for the report.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const data = summary.data;
  const shift = dashboard.data?.shift ?? null;
  const expected = shift
    ? (Number(shift.openingFloat) + Number(shift.cashTotal) - Number(shift.refundsTotal)).toFixed(4)
    : '0.0000';

  return (
    <div>
      <PageHeader
        title="Closing report"
        description="What the day took, how it was paid, and what is in the drawer."
        actions={
          <div className="flex items-center gap-2">
            <Link href="/app/pos" className="text-caption underline">
              Back to the till
            </Link>
            <Link href="/app/pos/transactions" className="text-caption underline">
              Sales transactions
            </Link>
            <Button variant="secondary" size="sm" onClick={() => void reloadAll()}>
              Refresh
            </Button>
          </div>
        }
      />

      <ResourceState
        loading={summary.loading || dashboard.loading || contextLoading}
        error={summary.error ?? dashboard.error ?? contextError}
      >
        {data ? (
          <div className="flex flex-col gap-4">
            <Result error={error ?? undefined} notice={notice ?? undefined} />

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile
                label="Gross takings"
                value={money(data.grossTakings, data.currency)}
                hint={`${data.billsSettled} bill(s) settled`}
              />
              <StatTile label="Refunds" value={money(data.refunds, data.currency)} />
              <StatTile label="Net" value={money(data.netTakings, data.currency)} />
              <StatTile label="Average ticket" value={money(data.averageTicket, data.currency)} />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Sales</CardTitle>
                </CardHeader>
                <CardContent>
                  <MoneyRow label="Bills opened" value={data.billsOpened} />
                  <MoneyRow label="Bills settled" value={data.billsSettled} />
                  <MoneyRow
                    label={`Bills voided (${data.billsVoided})`}
                    value={money(data.voidedAmount, data.currency)}
                    muted
                  />
                  <MoneyRow label="Subtotal" value={money(data.subtotal, data.currency)} />
                  <MoneyRow
                    label="Discounts"
                    value={`− ${money(data.discounts, data.currency)}`}
                    muted
                  />
                  <MoneyRow label="Tax" value={money(data.tax, data.currency)} />
                  <MoneyRow
                    label="Service charge"
                    value={money(data.serviceCharge, data.currency)}
                    muted
                  />
                  <MoneyRow label="Tips" value={money(data.tips, data.currency)} muted />
                  <MoneyRow
                    label="Net takings"
                    value={money(data.netTakings, data.currency)}
                    emphasis
                  />
                  <p className="mt-3 text-caption text-content-muted">
                    Business date {data.businessDate} (UTC). Every figure is derived from the
                    ledger, not from a separate totals table.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Payment mix</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.paymentMix.length === 0 ? (
                    <p className="text-body-sm text-content-muted">No payments today.</p>
                  ) : (
                    <table className="w-full text-body-sm">
                      <thead>
                        <tr className="text-left text-caption uppercase tracking-wide text-content-muted">
                          <th className="pb-2">Method</th>
                          <th className="pb-2 text-right">Count</th>
                          <th className="pb-2 text-right">Taken</th>
                          <th className="pb-2 text-right">Refunded</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.paymentMix.map((row) => (
                          <tr key={row.methodCode} className="border-t border-border-subtle">
                            <td className="py-2">{row.label}</td>
                            <td className="py-2 text-right tabular-nums">{row.count}</td>
                            <td className="py-2 text-right tabular-nums">
                              {money(row.amount, data.currency)}
                            </td>
                            <td className="py-2 text-right tabular-nums">
                              {money(row.refunded, data.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Drawer</CardTitle>
                </CardHeader>
                <CardContent>
                  {shift ? (
                    <>
                      <MoneyRow
                        label="Opening float"
                        value={money(shift.openingFloat, shift.currency)}
                      />
                      <MoneyRow label="Cash taken" value={money(shift.cashTotal, shift.currency)} />
                      <MoneyRow
                        label="Cash refunded"
                        value={`− ${money(shift.refundsTotal, shift.currency)}`}
                        muted
                      />
                      <MoneyRow label="Expected" value={money(expected, shift.currency)} emphasis />
                      <div className="mt-3 flex flex-wrap items-end gap-3">
                        <div className="w-40">
                          <MoneyField
                            label="Counted in drawer"
                            value={counted}
                            onChange={setCounted}
                            hint={`Expected ${money(expected, shift.currency)}`}
                          />
                        </div>
                        <div className="w-56">
                          <label className="flex flex-col gap-1 text-body-sm">
                            Note
                            <input
                              className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                              value={note}
                              onChange={(event) => setNote(event.target.value)}
                              placeholder="Bank drop, float carried over…"
                            />
                          </label>
                        </div>
                        <Button
                          disabled={busy || !can('shift.close')}
                          onClick={() => void closeShift()}
                        >
                          Close shift
                        </Button>
                      </div>
                      {!can('shift.close') ? (
                        <p className="mt-2 text-caption text-content-muted">
                          Closing the drawer needs the shift.close permission.
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <SurfaceNotice tone="info" title="No shift is open">
                      {closed
                        ? `The last shift closed with a variance of ${money(
                            closed.shift.variance ?? '0.0000',
                            closed.summary.currency,
                          )}.`
                        : 'Open a shift from the till before taking cash, and this is where it is counted out.'}
                    </SurfaceNotice>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Reconciliation</CardTitle>
                </CardHeader>
                <CardContent>
                  {reconciliation.data ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2 text-body-sm">
                        <span
                          className={
                            reconciliation.data.ok
                              ? 'text-intent-success-fg'
                              : 'text-intent-danger-fg'
                          }
                        >
                          {reconciliation.data.ok ? 'Agrees' : 'Disagrees'}
                        </span>
                        <span className="text-content-muted">
                          {reconciliation.data.paymentsChecked} payment(s) vs{' '}
                          {reconciliation.data.transactionsChecked} ledger entr(ies)
                        </span>
                      </div>
                      <p className="mt-2 text-caption text-content-muted">
                        Scope: {reconciliation.data.scope}. {reconciliation.data.provider.message}
                      </p>
                      {reconciliation.data.mismatches.length > 0 ? (
                        <ul className="mt-2 flex flex-col gap-1 text-body-sm">
                          {reconciliation.data.mismatches.map((mismatch) => (
                            <li
                              key={mismatch.paymentId}
                              className="rounded border border-intent-danger-border p-2"
                            >
                              <Link
                                href={`/app/pos/payments/${mismatch.paymentId}`}
                                className="underline"
                              >
                                {mismatch.billNumber}
                              </Link>{' '}
                              — {mismatch.detail}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-caption text-content-muted">
                          Nothing to correct. The payment status cache and the append-only ledger
                          say the same thing.
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-body-sm text-content-muted">Loading the reconciliation…</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ) : null}
      </ResourceState>
    </div>
  );
}
