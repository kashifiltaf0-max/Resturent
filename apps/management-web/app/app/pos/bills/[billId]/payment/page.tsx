'use client';

import type {
  Bill,
  PaymentActionResponse,
  PaymentMethodListResponse,
} from '@restaurant-os/contracts';
import { Card, CardContent, CardHeader, CardTitle, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { MethodOption, MoneyRow, ProviderBanner } from '@/components/pos-bits';
import { ResourceState } from '@/components/restaurant-context';
import { Button } from '@restaurant-os/ui';
import { MoneyField, Result, money } from '@/components/ui-bits';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-provider';
import { useResource } from '@/lib/use-resource';

/**
 * Choose how to pay.
 *
 * The amount defaults to the balance and is a decimal string throughout — the browser never does
 * arithmetic on money, it sends what the cashier typed and the server decides whether it is payable.
 *
 * Availability comes from the server, not from this screen: a card method is only selectable when an
 * adapter is actually active, and the reason it is not is shown where the cashier is looking.
 */
export default function PaymentMethodPage() {
  const { billId } = useParams<{ billId: string }>();
  const router = useRouter();
  const { can } = useAuth();

  const bill = useResource<Bill>(() => api.get<Bill>(`/bills/${billId}`), [billId]);
  const methods = useResource<PaymentMethodListResponse>(
    () =>
      bill.data
        ? api.get<PaymentMethodListResponse>(`/payments/methods?branchId=${bill.data.branchId}`)
        : Promise.reject(new Error('no bill')),
    [bill.data?.branchId],
  );

  const [methodId, setMethodId] = useState<string | null>(null);
  // `null` means "the balance", so the amount follows the bill until the operator overrides it.
  const [amountInput, setAmountInput] = useState<string | null>(null);
  const [tip, setTip] = useState('0.0000');
  const [tendered, setTendered] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = amountInput ?? bill.data?.balanceDue ?? '';

  const selected = methods.data?.data.find((method) => method.id === methodId) ?? null;
  const manual = selected ? !selected.provider : true;

  const submit = async () => {
    if (!bill.data || !selected) return;
    setBusy(true);
    setError(null);
    try {
      if (manual) {
        const result = await api.post<PaymentActionResponse>(`/bills/${billId}/payments/cash`, {
          amount,
          tipAmount: tip,
          ...(tendered ? { tenderedAmount: tendered } : {}),
        });
        router.push(
          result.payment.receiptId
            ? `/app/pos/receipts/${result.payment.receiptId}`
            : `/app/pos/payments/${result.payment.id}`,
        );
      } else {
        const result = await api.post<PaymentActionResponse>(`/bills/${billId}/payments`, {
          amount,
          methodId: selected.id,
          tipAmount: tip,
          idempotencyKey: globalThis.crypto.randomUUID(),
        });
        router.push(`/app/pos/payments/${result.payment.id}`);
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Take payment"
        description={
          bill.data
            ? `${bill.data.number} · balance ${money(bill.data.balanceDue, bill.data.currency)}`
            : undefined
        }
        actions={
          <Link href={`/app/pos/bills/${billId}`} className="text-caption underline">
            Back to the bill
          </Link>
        }
      />

      <ResourceState loading={bill.loading || methods.loading} error={bill.error ?? methods.error}>
        {bill.data && methods.data ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="flex flex-col gap-3 lg:col-span-2">
              <ProviderBanner provider={methods.data.provider} />
              <Result error={error ?? undefined} />

              <Card>
                <CardHeader>
                  <CardTitle>Method</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {methods.data.data.map((method) => (
                    <MethodOption
                      key={method.id}
                      method={method}
                      selected={method.id === methodId}
                      onSelect={() => setMethodId(method.id)}
                      disabled={!can('payment.take')}
                    />
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Amount</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-3">
                  <MoneyField
                    label="Amount against the bill"
                    value={amount}
                    onChange={setAmountInput}
                    hint="Never more than the balance"
                  />
                  <MoneyField
                    label="Tip"
                    value={tip}
                    onChange={setTip}
                    hint="Goes to staff, not the bill"
                  />
                  <MoneyField
                    label="Cash tendered"
                    value={tendered}
                    onChange={setTendered}
                    hint="Optional; used to work out change"
                    disabled={!manual}
                  />
                  <div className="sm:col-span-3 flex items-center gap-3">
                    <Button
                      onClick={() => void submit()}
                      disabled={busy || !selected || !can('payment.take') || manual === undefined}
                    >
                      {manual ? 'Record payment' : 'Start card payment'}
                    </Button>
                    {!can('payment.take') ? (
                      <span className="text-caption text-content-muted">
                        Your role cannot take payments.
                      </span>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Bill</CardTitle>
              </CardHeader>
              <CardContent>
                <MoneyRow label="Subtotal" value={money(bill.data.subtotal, bill.data.currency)} />
                <MoneyRow
                  label="Discount"
                  value={`− ${money(bill.data.discountTotal, bill.data.currency)}`}
                  muted
                />
                <MoneyRow label="Tax" value={money(bill.data.taxTotal, bill.data.currency)} muted />
                <MoneyRow
                  label="Service"
                  value={money(bill.data.serviceCharge, bill.data.currency)}
                  muted
                />
                <MoneyRow
                  label="Total"
                  value={money(bill.data.grandTotal, bill.data.currency)}
                  emphasis
                />
                <MoneyRow
                  label="Already paid"
                  value={money(bill.data.paidTotal, bill.data.currency)}
                  muted
                />
                <MoneyRow
                  label="Balance"
                  value={money(bill.data.balanceDue, bill.data.currency)}
                  emphasis
                />
                {bill.data.balanceDue === '0.0000' ? (
                  <SurfaceNotice tone="info" title="This bill is settled" className="mt-3">
                    There is nothing left to pay. A refund is taken from the payment, not from here.
                  </SurfaceNotice>
                ) : null}
              </CardContent>
            </Card>
          </div>
        ) : null}
      </ResourceState>
    </div>
  );
}
