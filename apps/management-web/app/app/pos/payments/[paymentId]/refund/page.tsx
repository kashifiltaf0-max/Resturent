'use client';

import type { Payment, PaymentActionResponse } from '@restaurant-os/contracts';
import { Button, Card, CardContent, CardHeader, CardTitle, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { MoneyRow, PaymentStatusBadge, SimulatedChip } from '@/components/pos-bits';
import { ResourceState } from '@/components/restaurant-context';
import { MoneyField, Result, money } from '@/components/ui-bits';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

/**
 * The refund screen.
 *
 * Three things it refuses to hide:
 *  - **What is left.** The amount defaults to the remainder, and the server rejects anything larger.
 *  - **That it cannot be undone.** A refund is a new ledger entry, not a reversal of the capture; the
 *    only way back is another payment.
 *  - **That a simulated payment refunds simulated money.** The banner says so before the button is
 *    pressed, not after.
 */
export default function RefundPage() {
  const { paymentId } = useParams<{ paymentId: string }>();
  const router = useRouter();
  const { can } = useAuth();

  const payment = useResource<Payment>(
    () => api.get<Payment>(`/payments/${paymentId}`),
    [paymentId],
  );
  // `null` means "whatever is still held", so the field follows the payment until the operator types.
  const [amountInput, setAmountInput] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const held = payment.data
    ? (Number(payment.data.amount) - Number(payment.data.refundedAmount)).toFixed(4)
    : '0.0000';

  const amount = amountInput ?? held;

  const submit = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.post<PaymentActionResponse>(`/payments/${paymentId}/refund`, {
        amount,
        reason,
      });
      setNotice(result.message);
      await payment.reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const data = payment.data;
  const refundable = data && (data.status === 'captured' || data.status === 'partially_refunded');

  return (
    <div>
      <PageHeader
        title="Refund a payment"
        description={
          data ? `${data.methodLabel} · ${money(data.amount, data.currency)}` : undefined
        }
        actions={
          <Link href={`/app/pos/payments/${paymentId}`} className="text-caption underline">
            Back to the payment
          </Link>
        }
      />

      <ResourceState loading={payment.loading} error={payment.error}>
        {data ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Amount to return</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <PaymentStatusBadge status={data.status} />
                  <SimulatedChip isSimulated={data.isSimulated} />
                </div>
                <Result error={error ?? undefined} notice={notice ?? undefined} />
                <MoneyRow label="Original amount" value={money(data.amount, data.currency)} />
                <MoneyRow
                  label="Already refunded"
                  value={money(data.refundedAmount, data.currency)}
                  muted
                />
                <MoneyRow label="Left to refund" value={money(held, data.currency)} emphasis />
                {refundable ? (
                  <>
                    <MoneyField
                      label="Refund amount"
                      value={amount}
                      onChange={setAmountInput}
                      hint="Defaults to everything still held"
                    />
                    <label className="flex flex-col gap-1 text-body-sm">
                      Reason
                      <input
                        className="h-9 rounded-md border border-border-default bg-surface-raised px-2"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="Cold food, wrong order, guest complaint"
                      />
                    </label>
                    <Button
                      disabled={busy || !can('payment.refund') || reason.trim().length < 3}
                      onClick={() => void submit()}
                    >
                      Refund {money(amount || '0.0000', data.currency)}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => router.push('/app/pos/transactions')}
                    >
                      See the ledger
                    </Button>
                  </>
                ) : (
                  <SurfaceNotice tone="info" title="Nothing to refund">
                    This payment is {data.status}. Only a captured or partially refunded payment can
                    be refunded.
                  </SurfaceNotice>
                )}
                {!can('payment.refund') ? (
                  <p className="text-caption text-content-muted">
                    Refunding needs the payment.refund permission; it is a manager action.
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Before you do this</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-body-sm text-content-muted">
                <p>
                  A refund is recorded as its own ledger entry with your name on it. It does not
                  delete the capture, and the audit trail keeps both.
                </p>
                <p>
                  Cash refunds come out of the drawer, so they are counted against the shift at
                  close. Card refunds go back through the provider that took them.
                </p>
                {data.isSimulated ? (
                  <p className="text-intent-warning-fg">
                    This payment was simulated. Refunding it changes the ledger and this
                    application’s numbers only; no money moves.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </div>
        ) : null}
      </ResourceState>
    </div>
  );
}
