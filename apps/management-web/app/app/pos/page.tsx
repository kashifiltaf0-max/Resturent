'use client';

import type { PosDashboard, TableServiceResponse } from '@restaurant-os/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  SurfaceNotice,
} from '@restaurant-os/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { BillStatusBadge, ProviderBanner } from '@/components/pos-bits';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { EmptyState, MoneyField, Result, StatTile, money } from '@/components/ui-bits';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

/**
 * The POS dashboard: the till's front door.
 *
 * It answers, in the order a cashier asks: is a drawer open (and if not, open one), what is waiting to
 * be paid (bills and seated tables), and how is the day going (takings, refunds, settled bills).
 *
 * The provider banner is not decoration. A cashier about to take a card needs to know, on this
 * screen, that the card path is simulated in this deployment.
 */
export default function PosDashboardPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();
  const router = useRouter();

  const dashboard = useResource<PosDashboard>(
    () => api.get<PosDashboard>(`/pos/branch/${branchId}/dashboard`),
    [branchId],
  );
  const tables = useResource<TableServiceResponse>(
    () => api.get<TableServiceResponse>(`/operations/branch/${branchId}/tables`),
    [branchId],
  );

  const [float, setFloat] = useState('100.0000');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!can('payment.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot see the till. Ask an administrator for the payment.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const data = dashboard.data;

  const openShift = () =>
    run(async () => {
      await api.post(`/pos/branch/${branchId}/shifts`, { openingFloat: float });
      setNotice('Shift opened. Count the float twice before you trust it.');
      await dashboard.reload();
    });

  const billTable = (sessionId: string) =>
    run(async () => {
      const bill = await api.post<{ id: string }>(`/bills?branchId=${branchId}`, {
        diningSessionId: sessionId,
      });
      router.push(`/app/pos/bills/${bill.id}`);
    });

  const openTables = (tables.data?.data ?? []).filter((table) => table.sessionId !== null);

  return (
    <div>
      <PageHeader
        title="Till"
        description="Open a drawer, settle bills, and see what today has taken."
        actions={
          <div className="flex items-center gap-2">
            <Link href="/app/pos/transactions" className="text-caption underline">
              Sales transactions
            </Link>
            <Link href="/app/pos/closing" className="text-caption underline">
              Closing report
            </Link>
            <Button variant="secondary" size="sm" onClick={() => void dashboard.reload()}>
              Refresh
            </Button>
          </div>
        }
      />

      <ResourceState
        loading={dashboard.loading || contextLoading}
        error={dashboard.error ?? contextError}
      >
        {data ? (
          <>
            <div className="flex flex-col gap-3">
              <ProviderBanner provider={data.provider} />
              <Result error={error ?? undefined} notice={notice ?? undefined} />

              {data.shift ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Shift open</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      <StatTile
                        label="Opening float"
                        value={money(data.shift.openingFloat, data.currency)}
                      />
                      <StatTile
                        label="Cash taken"
                        value={money(data.shift.cashTotal, data.currency)}
                        hint={`${data.shift.cashPayments} cash payment(s)`}
                      />
                      <StatTile
                        label="Cash refunded"
                        value={money(data.shift.refundsTotal, data.currency)}
                      />
                      <StatTile
                        label="Expected in drawer"
                        value={money(
                          (
                            Number(data.shift.openingFloat) +
                            Number(data.shift.cashTotal) -
                            Number(data.shift.refundsTotal)
                          ).toFixed(4),
                          data.currency,
                        )}
                        hint="Float + cash in − cash out"
                      />
                    </div>
                    <p className="mt-3 text-caption text-content-muted">
                      Opened {new Date(data.shift.openedAt).toLocaleString()}. Close the drawer from{' '}
                      <Link href="/app/pos/closing" className="underline">
                        the closing report
                      </Link>
                      .
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardHeader>
                    <CardTitle>No shift is open</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="mb-3 text-body-sm text-content-muted">
                      A shift is the drawer. Cash taken outside one cannot be counted against
                      anything, so open it before the first payment.
                    </p>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="w-48">
                        <MoneyField
                          label="Opening float"
                          value={float}
                          onChange={setFloat}
                          hint="Cash already in the drawer"
                        />
                      </div>
                      <Button
                        onClick={() => void openShift()}
                        disabled={busy || !can('shift.open')}
                      >
                        Open shift
                      </Button>
                      {!can('shift.open') ? (
                        <span className="text-caption text-content-muted">
                          Needs the shift.open permission.
                        </span>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <StatTile label="Open bills" value={data.summary.openBills} />
              <StatTile label="Tables awaiting payment" value={data.summary.openTables} />
              <StatTile
                label="Settled today"
                value={data.summary.billsSettledToday}
                hint="Bills paid in full"
              />
              <StatTile
                label="Takings today"
                value={money(data.summary.takingsToday, data.currency)}
              />
              <StatTile
                label="Refunds today"
                value={money(data.summary.refundsToday, data.currency)}
              />
            </div>

            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Bills</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.bills.length === 0 ? (
                    <EmptyState title="No bills yet">
                      Open one from a seated table on the right, or from an order’s screen.
                    </EmptyState>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {data.bills.map((bill) => (
                        <li
                          key={bill.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle px-3 py-2"
                        >
                          <div>
                            <p className="text-body-sm font-medium">
                              {bill.number}
                              {bill.tableName ? ` · ${bill.tableName}` : ''}
                            </p>
                            <p className="text-caption text-content-muted">
                              {bill.items.length} line(s) · balance{' '}
                              {money(bill.balanceDue, bill.currency)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <BillStatusBadge status={bill.status} />
                            <span className="text-body-sm tabular-nums">
                              {money(bill.grandTotal, bill.currency)}
                            </span>
                            <Link
                              href={`/app/pos/bills/${bill.id}`}
                              className="text-caption text-ember-600 underline"
                            >
                              Open
                            </Link>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Trouble at the till?</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2 text-body-sm text-content-muted">
                  <p>
                    A bill is settled with one or more payments. Cash is recorded and captured at
                    once; card goes to the provider first and is confirmed before it is captured.
                  </p>
                  <p>
                    A payment can be refunded in full or in part. A bill with money against it is
                    refunded, never voided — voiding would remove the record of money that moved.
                  </p>
                  {!can('payment.refund') ? (
                    <Badge tone="neutral">Your role cannot refund payments</Badge>
                  ) : null}
                </CardContent>
              </Card>
            </div>

            {can('order.read') ? (
              <Card className="mt-4">
                <CardHeader>
                  <CardTitle>Tables to bill</CardTitle>
                </CardHeader>
                <CardContent>
                  {openTables.length === 0 ? (
                    <p className="text-body-sm text-content-muted">
                      No seated table is waiting on a bill.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {openTables.map((table) => (
                        <li
                          key={table.tableId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle px-3 py-2"
                        >
                          <div>
                            <p className="text-body-sm font-medium">
                              {table.name} · {table.seatedMinutes ?? 0} min
                            </p>
                            <p className="text-caption text-content-muted">
                              {table.orders} order(s), running total{' '}
                              {money(table.runningTotal, data.currency)}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy || !can('bill.create')}
                            onClick={() => table.sessionId && void billTable(table.sessionId)}
                          >
                            Bill this table
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ) : null}

            {!can('bill.create') ? (
              <SurfaceNotice tone="info" title="Read-only till" className="mt-4">
                Your role can see the till but not open bills. Ask for the bill.create permission.
              </SurfaceNotice>
            ) : null}
          </>
        ) : null}
      </ResourceState>
    </div>
  );
}
