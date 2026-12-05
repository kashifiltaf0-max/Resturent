'use client';

import type { Receipt } from '@restaurant-os/contracts';
import { Badge, Button, Card, CardContent } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import { PageHeader } from '@/components/app-shell';
import { ResourceState } from '@/components/restaurant-context';
import { money } from '@/components/ui-bits';
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

interface ReceiptSnapshot {
  businessDate?: string;
  branchName?: string;
  billNumber?: string;
  lines?: { description: string; quantity: number; unitPrice: string; lineTotal: string }[];
  subtotal?: string;
  discount?: string;
  tax?: string;
  serviceCharge?: string;
  grandTotal?: string;
  issuedAt?: string;
  payment?: {
    method?: string;
    methodCode?: string;
    provider?: string | null;
    reference?: string | null;
    cardBrand?: string | null;
    cardLast4?: string | null;
    amount?: string;
    tip?: string;
    total?: string;
    isSimulated?: boolean;
  };
}

/**
 * The receipt.
 *
 * A receipt is issued once, at capture, and this screen is a **reprint** — the same row, the same
 * number, the same frozen snapshot. It is deliberately not recomputed from the bill: a bill can gain a
 * line afterwards, and a receipt that changed after the guest left would be worthless.
 */
export default function ReceiptPage() {
  const { receiptId } = useParams<{ receiptId: string }>();
  const receipt = useResource<Receipt>(
    () => api.get<Receipt>(`/receipts/${receiptId}`),
    [receiptId],
  );
  const data = receipt.data;
  const snapshot = (data?.snapshot ?? {}) as ReceiptSnapshot;

  return (
    <div>
      <PageHeader
        title={data ? `Receipt ${data.number}` : 'Receipt'}
        description="A reprint of the document issued at capture. Printing it again does not issue a new one."
        actions={
          <div className="flex items-center gap-2">
            {data ? (
              <Link href={`/app/pos/bills/${data.billId}`} className="text-caption underline">
                Open bill
              </Link>
            ) : null}
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              Print
            </Button>
          </div>
        }
      />

      <ResourceState loading={receipt.loading} error={receipt.error}>
        {data ? (
          <div className="mx-auto w-full max-w-md">
            <Card>
              <CardContent className="flex flex-col gap-3 py-6 font-mono text-body-sm">
                <div className="text-center">
                  <p className="text-body font-semibold">{data.branchName}</p>
                  <p className="text-caption text-content-muted">
                    Bill {data.billNumber} · {snapshot.businessDate ?? ''}
                  </p>
                  <p className="text-caption text-content-muted">Receipt {data.number}</p>
                </div>

                <div className="border-y border-dashed border-border-subtle py-2">
                  {(snapshot.lines ?? []).map((line, index) => (
                    <div
                      key={`${line.description}-${index}`}
                      className="flex justify-between gap-2"
                    >
                      <span className="truncate">
                        {line.quantity}× {line.description}
                      </span>
                      <span className="tabular-nums">{money(line.lineTotal, data.currency)}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="tabular-nums">
                      {money(snapshot.subtotal ?? '0', data.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-content-muted">
                    <span>Discount</span>
                    <span className="tabular-nums">
                      − {money(snapshot.discount ?? '0', data.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Tax</span>
                    <span className="tabular-nums">
                      {money(snapshot.tax ?? '0', data.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Service</span>
                    <span className="tabular-nums">
                      {money(snapshot.serviceCharge ?? '0', data.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border-subtle pt-1 font-semibold">
                    <span>Total</span>
                    <span className="tabular-nums">
                      {money(snapshot.grandTotal ?? data.total, data.currency)}
                    </span>
                  </div>
                </div>

                <div className="border-t border-dashed border-border-subtle pt-2">
                  <div className="flex justify-between">
                    <span>Paid by</span>
                    <span>{snapshot.payment?.method ?? '—'}</span>
                  </div>
                  {snapshot.payment?.cardLast4 ? (
                    <div className="flex justify-between">
                      <span>Card</span>
                      <span>
                        {snapshot.payment.cardBrand} •••• {snapshot.payment.cardLast4}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between">
                    <span>Payment</span>
                    <span className="tabular-nums">
                      {money(snapshot.payment?.amount ?? data.total, data.currency)}
                    </span>
                  </div>
                  {snapshot.payment?.tip && snapshot.payment.tip !== '0.0000' ? (
                    <div className="flex justify-between">
                      <span>Tip</span>
                      <span className="tabular-nums">
                        {money(snapshot.payment.tip, data.currency)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between font-semibold">
                    <span>Total paid</span>
                    <span className="tabular-nums">
                      {money(snapshot.payment?.total ?? data.total, data.currency)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <Badge tone="neutral">Reprint</Badge>
                  {snapshot.payment?.isSimulated ? (
                    <Badge tone="warning">Simulated — no card was charged</Badge>
                  ) : null}
                  {snapshot.payment?.reference ? (
                    <span className="text-caption text-content-muted">
                      Ref {snapshot.payment.reference}
                    </span>
                  ) : null}
                </div>
                <p className="text-center text-caption text-content-muted">
                  Issued {new Date(data.issuedAt).toLocaleString()}
                </p>
              </CardContent>
            </Card>
          </div>
        ) : null}
      </ResourceState>
    </div>
  );
}
