'use client';

import type { GuestOrder, Review } from '@restaurant-os/contracts';
import { Button, buttonStyles, cn } from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { ErrorBlock, LoadingBlock } from '@/components/guest-ui';
import { ApiError, api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

const categories = [
  { value: 'food_quality', label: 'The food' },
  { value: 'wait_time', label: 'The wait' },
  { value: 'service', label: 'The service' },
  { value: 'order_accuracy', label: 'The order' },
  { value: 'cleanliness', label: 'The table' },
  { value: 'pricing', label: 'The price' },
  { value: 'other', label: 'Something else' },
] as const;

/**
 * Screen 11 — the review.
 *
 * Offered only once the food has arrived, and only once per order: the server enforces both, this
 * screen just avoids showing a form that would be refused. One tap sets the rating; everything else
 * is optional, because a guest holding a phone at a table should be able to leave in five seconds.
 */
export default function ReviewPage() {
  const params = useParams<{ token: string; orderId: string }>();
  const { token, orderId } = params;

  const order = useResource<GuestOrder>(
    () => api.get<GuestOrder>(`/public/tables/${token}/orders/${orderId}`),
    [token, orderId],
  );

  const [rating, setRating] = useState(0);
  const [foodRating, setFoodRating] = useState(0);
  const [serviceRating, setServiceRating] = useState(0);
  const [comment, setComment] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (order.loading) return <LoadingBlock label="Loading your order…" rows={2} />;
  if (order.error)
    return (
      <ErrorBlock
        title="Could not load this order"
        message={order.error}
        onRetry={() => void order.reload()}
      />
    );

  if (done) {
    return (
      <div className="flex flex-col gap-4 text-center">
        <p className="text-heading font-semibold">Thank you</p>
        <p className="text-body-sm text-content-secondary">
          Your feedback goes straight to the team at {order.data?.branch.name ?? 'the restaurant'}.
        </p>
        <Link href={`/t/${token}`} className={buttonStyles({ size: 'lg' })}>
          Back to the restaurant
        </Link>
      </div>
    );
  }

  if (!order.data?.canReview) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-heading font-semibold">Not yet</h1>
        <p className="text-body-sm text-content-secondary">
          You can review this order once it has been served. If you have already reviewed it, thank
          you.
        </p>
        <Link
          href={`/t/${token}/order/${orderId}`}
          className="text-body-sm text-ember-600 underline"
        >
          Back to your order
        </Link>
      </div>
    );
  }

  async function submit() {
    if (submitting || rating === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.post<Review>(`/public/tables/${token}/orders/${orderId}/review`, {
        rating,
        foodRating: foodRating || null,
        serviceRating: serviceRating || null,
        comment: comment.trim() || null,
        complaintCategory: category,
      });
      setDone(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'We could not save your review. Please try again.',
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-heading font-semibold">How was it?</h1>
        <p className="text-body-sm text-content-secondary">
          Order #{order.data.orderNumber} · {order.data.branch.name}
        </p>
      </header>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-body-sm font-semibold">Overall</legend>
        <StarPicker value={rating} onChange={setRating} label="Overall rating" />
      </fieldset>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <fieldset className="flex flex-col gap-2">
          <legend className="text-body-sm font-semibold">Food (optional)</legend>
          <StarPicker value={foodRating} onChange={setFoodRating} label="Food rating" size="sm" />
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-body-sm font-semibold">Service (optional)</legend>
          <StarPicker
            value={serviceRating}
            onChange={setServiceRating}
            label="Service rating"
            size="sm"
          />
        </fieldset>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-body-sm font-semibold">What stood out? (optional)</span>
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="The kebab was excellent; the wait was long…"
          className="rounded-md border border-border-default bg-surface-raised px-3 py-2 text-body-sm"
        />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-body-sm font-semibold">
          If something went wrong (optional)
        </legend>
        <div className="flex flex-wrap gap-2">
          {categories.map((entry) => (
            <button
              key={entry.value}
              type="button"
              aria-pressed={category === entry.value}
              onClick={() => setCategory(category === entry.value ? null : entry.value)}
              className={cn(
                'h-9 rounded-full border px-3 text-body-sm',
                category === entry.value
                  ? 'border-ember-600 bg-ember-600 text-content-on-brand'
                  : 'border-border-default text-content-secondary',
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </fieldset>

      {error ? <ErrorBlock title="Review not saved" message={error} /> : null}

      <Button
        size="lg"
        loading={submitting}
        disabled={rating === 0 || submitting}
        onClick={() => void submit()}
      >
        Send review
      </Button>
      <Link
        href={`/t/${token}/order/${orderId}`}
        className="text-center text-body-sm text-content-muted underline"
      >
        Not now
      </Link>
    </div>
  );
}

function StarPicker({
  value,
  onChange,
  label,
  size = 'md',
}: {
  value: number;
  onChange: (next: number) => void;
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} out of 5`}
          onClick={() => onChange(star)}
          className={cn(
            'grid place-items-center rounded-md',
            size === 'md' ? 'size-11 text-2xl' : 'size-9 text-lg',
            star <= value ? 'text-ember-600' : 'text-content-muted',
          )}
        >
          {star <= value ? '★' : '☆'}
        </button>
      ))}
    </div>
  );
}
