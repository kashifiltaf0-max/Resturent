'use client';

import type { Payment, PaymentActionResponse } from '@restaurant-os/contracts';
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
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { MoneyRow, PaymentStatusBadge, SimulatedChip } from '@/components/pos-bits';
import { ResourceState } from '@/components/restaurant-context';
import { Result, money } from '@/components/ui-bits';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

/**
 * Where a payment stands.
 *
 * The screen exists because the honest answer to "did it go through?" is not a checkmark: it is a
 * status, a reference, and — when the adapter is simulated — the word simulated next to both. A
 * cashier can capture an authorised payment here, cancel one that will never complete, or send the
 * guest back with a full or partial refund.
 */
export default function PaymentStatusPage() {
  const { paymentId } = useParams<{ paymentId: string }>();
  const { can } = useAuth();

  const payment = useResource<Payment>(
    () => api.get<Payment>(`/payments/${paymentId}`),
    [paymentId],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const act = async (path: string, body: unknown) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.post<PaymentActionResponse>(path, body);
      setNotice(result.message);
      await payment.reload();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const data = payment.data;
  const canConfirm = data && (data.status === 'authorised' || data.status === 'pending');

  return (
    <div>
      <PageHeader
        title="Payment"
        description={data ? `${data.methodLabel} · ${data.currency}` : undefined}
        actions={
          data ? (
            <div className="flex items-center gap-2">
              <Link href={`/app/pos/bills/${data.billId}`} className="text-caption underline">
                Open bill
              </Link>
              {data.receiptId ? (
                <Link
                  href={`/app/pos/receipts/${data.receiptId}`}
                  className="text-caption underline"
                >
                  Receipt {data.receiptNumber}
                </Link>
              ) : null}
            </div>
          ) : null
        }
      />

      <ResourceState loading={payment.loading} error={payment.error}>
        {data ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Status</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <PaymentStatusBadge status={data.status} />
                  <SimulatedChip isSimulated={data.isSimulated} />
                  {data.cardLast4 ? (
                    <Badge tone="neutral">
                      {data.cardBrand ?? 'card'} •••• {data.cardLast4}
                    </Badge>
                  ) : null}
                </div>

                <Result error={error ?? undefined} notice={notice ?? undefined} />

                <div>
                  <MoneyRow label="Amount" value={money(data.amount, data.currency)} />
                  <MoneyRow label="Tip" value={money(data.tipAmount, data.currency)} muted />
                  <MoneyRow
                    label="Refunded"
                    value={money(data.refundedAmount, data.currency)}
                    muted
                  />
                  <MoneyRow
                    label="Still held"
                    value={money(
                      (Number(data.amount) - Number(data.refundedAmount)).toFixed(4),
                      data.currency,
                    )}
                    emphasis
                  />
                </div>

                <dl className="grid gap-2 text-body-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-caption uppercase tracking-wide text-content-muted">
                      Provider
                    </dt>
                    <dd>{data.provider ?? 'none — recorded by staff'}</dd>
                  </div>
                  <div>
                    <dt className="text-caption uppercase tracking-wide text-content-muted">
                      Reference
                    </dt>
                    <dd className="break-all font-mono text-caption">
                      {data.providerReference ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-caption uppercase tracking-wide text-content-muted">
                      Created
                    </dt>
                    <dd>{new Date(data.createdAt).toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt className="text-caption uppercase tracking-wide text-content-muted">
                      Captured
                    </dt>
                    <dd>{data.capturedAt ? new Date(data.capturedAt).toLocaleString() : '—'}</dd>
                  </div>
                </dl>

                {data.failureReason ? (
                  <SurfaceNotice tone="danger" title="This payment was declined">
                    {data.failureReason} ({data.failureCode ?? 'no code'}). Nothing was captured;
                    take payment again with another method.
                  </SurfaceNotice>
                ) : null}

                {data.isSimulated ? (
                  <SurfaceNotice tone="info" title="Simulated payment">
                    This went through the built-in adapter. No card was charged and no money moved;
                    the ledger entry exists so the workflow can be tested end to end.
                  </SurfaceNotice>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  {canConfirm && can('payment.take') ? (
                    <>
                      <Button
                        disabled={busy}
                        onClick={() => void act(`/payments/${data.id}/confirm`, {})}
                      >
                        Capture payment
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          void act(`/payments/${data.id}/cancel`, {
                            reason: 'Cancelled at the till',
                          })
                        }
                      >
                        Cancel
                      </Button>
                    </>
                  ) : null}
                  {(data.status === 'captured' || data.status === 'partially_refunded') &&
                  can('payment.refund') ? (
                    <Link
                      href={`/app/pos/payments/${data.id}/refund`}
                      className="rounded-md border border-border-default px-3 py-1.5 text-body-sm"
                    >
                      Refund this payment
                    </Link>
                  ) : null}
                  {data.status === 'captured' && !can('payment.refund') ? (
                    <span className="text-caption text-content-muted">
                      Refunds need the payment.refund permission.
                    </span>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>What this means</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-body-sm text-content-muted">
                <p>
                  <strong className="text-content-primary">Pending / authorised</strong> — the
                  provider has the request but no money has been taken.
                </p>
                <p>
                  <strong className="text-content-primary">Captured</strong> — the money is against
                  the bill and a receipt was issued.
                </p>
                <p>
                  <strong className="text-content-primary">Refunded</strong> — everything held was
                  returned. The ledger keeps both the capture and the refund.
                </p>
                <p>Every one of those transitions appends to the ledger; none of them edits it.</p>
              </CardContent>
            </Card>
          </div>
        ) : null}
      </ResourceState>
    </div>
  );
}
