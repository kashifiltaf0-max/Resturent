'use client';

import type { Bill } from '@restaurant-os/contracts';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import {
  BillStatusBadge,
  MoneyRow,
  PaymentStatusBadge,
  SimulatedChip,
} from '@/components/pos-bits';
import { ResourceState } from '@/components/restaurant-context';
import { MoneyField, Result, money } from '@/components/ui-bits';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

/**
 * The bill.
 *
 * Its lines are frozen: once a bill is opened, the food on it does not change because someone edited
 * the order afterwards. Corrections are a manual line (corkage, a charge) or a discount with a reason,
 * both of which leave an audit trail and neither of which rewrites a line a guest may already have
 * seen.
 *
 * Payment is a separate screen on purpose. Picking a method, entering an amount and confirming a card
 * are three decisions, and a cashier should make them with the whole bill in front of them.
 */
export default function BillPage() {
  const { billId } = useParams<{ billId: string }>();
  const router = useRouter();
  const { can } = useAuth();

  const bill = useResource<Bill>(() => api.get<Bill>(`/bills/${billId}`), [billId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [line, setLine] = useState({
    description: '',
    quantity: '1',
    unitPrice: '0.0000',
    taxPercent: '0',
  });
  const [discount, setDiscount] = useState({ amount: '0.0000', reason: '' });
  const [voidReason, setVoidReason] = useState('');
  const [parts, setParts] = useState('2');

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      await bill.reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const addLine = () =>
    run(async () => {
      await api.post(`/bills/${billId}/items`, {
        description: line.description,
        quantity: Number(line.quantity),
        unitPrice: line.unitPrice,
        taxPercent: Number(line.taxPercent),
      });
      setLine({ description: '', quantity: '1', unitPrice: '0.0000', taxPercent: '0' });
      setNotice('Line added to the bill.');
    });

  const applyDiscount = () =>
    run(async () => {
      await api.post(`/bills/${billId}/discount`, discount);
      setDiscount({ amount: '0.0000', reason: '' });
      setNotice('Discount applied and written to the audit trail.');
    });

  const voidBill = () =>
    run(async () => {
      await api.post(`/bills/${billId}/void`, { reason: voidReason });
      setNotice('Bill voided.');
    });

  const splitBill = () =>
    run(async () => {
      const result = await api.post<{ data: Bill[] }>(`/bills/${billId}/split`, {
        parts: Number(parts),
      });
      setNotice(`Split into ${result.data.length} bills. Open one of them to take payment.`);
    });

  const data = bill.data;
  const editable = data && (data.status === 'open' || data.status === 'partially_paid');

  return (
    <div>
      <PageHeader
        title={data ? `Bill ${data.number}` : 'Bill'}
        description={
          data
            ? `${data.items.length} line(s) · ${data.tableName ?? 'Counter'} · opened ${new Date(
                data.createdAt,
              ).toLocaleString()}`
            : undefined
        }
        actions={
          <div className="flex items-center gap-2">
            <Link href="/app/pos" className="text-caption underline">
              Back to the till
            </Link>
            {data && data.balanceDue !== '0.0000' ? (
              <Link
                href={`/app/pos/bills/${billId}/payment`}
                className="rounded-md bg-ember-600 px-3 py-1.5 text-body-sm font-medium text-content-on-brand"
              >
                Take payment
              </Link>
            ) : null}
          </div>
        }
      />

      <ResourceState loading={bill.loading} error={bill.error}>
        {data ? (
          <div className="flex flex-col gap-4">
            <Result error={error ?? undefined} notice={notice ?? undefined} />

            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Lines</CardTitle>
                </CardHeader>
                <CardContent>
                  <table className="w-full text-body-sm">
                    <thead>
                      <tr className="text-left text-caption uppercase tracking-wide text-content-muted">
                        <th className="pb-2">Item</th>
                        <th className="pb-2 text-right">Qty</th>
                        <th className="pb-2 text-right">Unit</th>
                        <th className="pb-2 text-right">Tax</th>
                        <th className="pb-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((item) => (
                        <tr key={item.id} className="border-t border-border-subtle">
                          <td className="py-2">
                            {item.description}
                            {item.fromOrder ? null : (
                              <Badge tone="neutral" className="ml-2">
                                Manual
                              </Badge>
                            )}
                          </td>
                          <td className="py-2 text-right tabular-nums">{item.quantity}</td>
                          <td className="py-2 text-right tabular-nums">
                            {money(item.unitPrice, data.currency)}
                          </td>
                          <td className="py-2 text-right tabular-nums">
                            {money(item.taxAmount, data.currency)}
                          </td>
                          <td className="py-2 text-right tabular-nums">
                            {money(item.lineTotal, data.currency)}
                          </td>
                        </tr>
                      ))}
                      {data.items.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-3 text-content-muted">
                            Nothing on this bill yet. Add a line below, or bill a table with orders.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>

                  <div className="mt-4 border-t border-border-subtle pt-3">
                    <MoneyRow label="Subtotal" value={money(data.subtotal, data.currency)} />
                    <MoneyRow
                      label="Discount"
                      value={`− ${money(data.discountTotal, data.currency)}`}
                      muted
                    />
                    <MoneyRow label="Tax" value={money(data.taxTotal, data.currency)} muted />
                    <MoneyRow
                      label="Service charge"
                      value={money(data.serviceCharge, data.currency)}
                      muted
                    />
                    <MoneyRow
                      label="Total"
                      value={money(data.grandTotal, data.currency)}
                      emphasis
                    />
                    <MoneyRow label="Paid" value={money(data.paidTotal, data.currency)} muted />
                    <MoneyRow
                      label="Balance due"
                      value={money(data.balanceDue, data.currency)}
                      emphasis
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Status</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <BillStatusBadge status={data.status} />
                    <span className="text-caption text-content-muted">{data.currency}</span>
                  </div>
                  {data.settledAt ? (
                    <p className="text-caption text-content-muted">
                      Settled {new Date(data.settledAt).toLocaleString()}
                    </p>
                  ) : null}
                  {data.voidedAt ? (
                    <p className="text-caption text-intent-danger-fg">
                      Voided {new Date(data.voidedAt).toLocaleString()} — {data.voidReason}
                    </p>
                  ) : null}
                  <p className="text-caption text-content-muted">
                    {data.orderIds.length} order(s) on this bill. Order status and payment status
                    are tracked separately: food can be served before it is paid, and paid before it
                    is served.
                  </p>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Payments</CardTitle>
              </CardHeader>
              <CardContent>
                {data.payments.length === 0 ? (
                  <p className="text-body-sm text-content-muted">
                    Nothing has been taken against this bill.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {data.payments.map((payment) => (
                      <li
                        key={payment.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-subtle px-3 py-2"
                      >
                        <div>
                          <p className="flex items-center gap-2 text-body-sm font-medium">
                            {payment.methodLabel}
                            <SimulatedChip isSimulated={payment.isSimulated} />
                          </p>
                          <p className="text-caption text-content-muted">
                            {payment.providerReference ?? 'recorded by staff'}
                            {payment.cardLast4 ? ` · •••• ${payment.cardLast4}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <PaymentStatusBadge status={payment.status} />
                          <span className="text-body-sm tabular-nums">
                            {money(payment.amount, payment.currency)}
                          </span>
                          <Link
                            href={`/app/pos/payments/${payment.id}`}
                            className="text-caption text-ember-600 underline"
                          >
                            Status
                          </Link>
                          {payment.receiptId ? (
                            <Link
                              href={`/app/pos/receipts/${payment.receiptId}`}
                              className="text-caption text-ember-600 underline"
                            >
                              Receipt
                            </Link>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {editable ? (
              <div className="grid gap-4 lg:grid-cols-3">
                <Card>
                  <CardHeader>
                    <CardTitle>Add a line</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1 text-body-sm">
                      Description
                      <input
                        className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                        value={line.description}
                        onChange={(event) => setLine({ ...line, description: event.target.value })}
                        placeholder="Corkage"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-body-sm">
                      Quantity
                      <input
                        className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                        inputMode="numeric"
                        value={line.quantity}
                        onChange={(event) => setLine({ ...line, quantity: event.target.value })}
                      />
                    </label>
                    <MoneyField
                      label="Unit price"
                      value={line.unitPrice}
                      onChange={(value) => setLine({ ...line, unitPrice: value })}
                    />
                    <MoneyField
                      label="Tax percent"
                      value={line.taxPercent}
                      onChange={(value) => setLine({ ...line, taxPercent: value })}
                      hint="0 for no tax on this line"
                    />
                    <Button
                      variant="secondary"
                      disabled={busy || !can('bill.create') || line.description.trim().length < 1}
                      onClick={() => void addLine()}
                    >
                      Add line
                    </Button>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Discount</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <MoneyField
                      label="Amount off the subtotal"
                      value={discount.amount}
                      onChange={(value) => setDiscount({ ...discount, amount: value })}
                    />
                    <label className="flex flex-col gap-1 text-body-sm">
                      Reason
                      <input
                        className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                        value={discount.reason}
                        onChange={(event) =>
                          setDiscount({ ...discount, reason: event.target.value })
                        }
                        placeholder="Regular guest"
                      />
                    </label>
                    <Button
                      variant="secondary"
                      disabled={busy || !can('bill.create') || discount.reason.trim().length < 3}
                      onClick={() => void applyDiscount()}
                    >
                      Apply discount
                    </Button>
                    <p className="text-caption text-content-muted">
                      A discount replaces the current one, and the reason is stored, not just
                      logged.
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Split or void</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1 text-body-sm">
                      Split into
                      <input
                        className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                        inputMode="numeric"
                        value={parts}
                        onChange={(event) => setParts(event.target.value)}
                      />
                    </label>
                    <Button
                      variant="secondary"
                      disabled={busy || !can('bill.create') || data.status !== 'open'}
                      onClick={() => void splitBill()}
                    >
                      Split evenly
                    </Button>
                    <label className="mt-2 flex flex-col gap-1 text-body-sm">
                      Void reason
                      <input
                        className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                        value={voidReason}
                        onChange={(event) => setVoidReason(event.target.value)}
                        placeholder="Wrong table"
                      />
                    </label>
                    <Button
                      variant="secondary"
                      disabled={busy || !can('bill.void') || voidReason.trim().length < 3}
                      onClick={() => void voidBill()}
                    >
                      Void bill
                    </Button>
                    {!can('bill.void') ? (
                      <p className="text-caption text-content-muted">
                        Voiding needs a manager (bill.void).
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              </div>
            ) : (
              <p className="text-caption text-content-muted">
                This bill is {data.status}; it can no longer be edited. Refunds are taken from the
                payment, above.
              </p>
            )}

            <button
              type="button"
              className="w-fit text-caption underline"
              onClick={() => router.refresh()}
            >
              Refresh this bill
            </button>
          </div>
        ) : null}
      </ResourceState>
    </div>
  );
}
