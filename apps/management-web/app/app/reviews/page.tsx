'use client';

import type { StaffReviewListResponse } from '@restaurant-os/contracts';
import { Badge, SurfaceNotice } from '@restaurant-os/ui';
import Link from 'next/link';

import { PageHeader } from '@/components/app-shell';
import {
  NoRestaurantNotice,
  ResourceState,
  useRestaurantContext,
} from '@/components/restaurant-context';
import { EmptyState } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

const categoryLabels: Record<string, string> = {
  food_quality: 'Food quality',
  wait_time: 'Wait time',
  service: 'Service',
  order_accuracy: 'Order accuracy',
  cleanliness: 'Cleanliness',
  pricing: 'Pricing',
  other: 'Other',
};

/** Guest feedback, next to the order it is about — the point of collecting it at all. */
export default function ReviewsPage() {
  const { branchId, loading: contextLoading, error: contextError } = useRestaurantContext();
  const { can } = useAuth();

  const reviews = useResource<StaffReviewListResponse>(
    () => api.get<StaffReviewListResponse>(`/reviews?branchId=${branchId}&limit=50`),
    [branchId],
  );

  if (!can('review.read')) {
    return (
      <p className="text-body-sm text-content-muted">
        Your role cannot read reviews. Ask an administrator for the review.read permission.
      </p>
    );
  }
  if (!contextLoading && !branchId) return <NoRestaurantNotice />;

  const summary = reviews.data?.summary;

  return (
    <div>
      <PageHeader
        title="Reviews"
        description="What guests said, newest first. Reviews can only be left on an order that was served."
      />

      <ResourceState
        loading={reviews.loading || contextLoading}
        error={reviews.error ?? contextError}
      >
        {summary && summary.count > 0 ? (
          <div className="mb-4 flex flex-wrap items-center gap-4 rounded-lg border border-border-subtle bg-surface-raised px-4 py-3">
            <div>
              <p className="text-caption text-content-muted">Average rating</p>
              <p className="text-heading-md font-semibold tabular-nums">
                {Number(summary.averageRating).toFixed(1)} / 5
              </p>
            </div>
            <div>
              <p className="text-caption text-content-muted">Reviews</p>
              <p className="text-heading-md font-semibold tabular-nums">{summary.count}</p>
            </div>
          </div>
        ) : null}

        {(reviews.data?.data ?? []).length === 0 ? (
          <EmptyState title="No reviews yet">
            Guests are offered a review once an order is served; theirs will appear here.
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {reviews.data!.data.map((review) => (
              <li
                key={review.id}
                className="rounded-lg border border-border-subtle bg-surface-raised p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-body-sm font-semibold tabular-nums">
                      {'★'.repeat(review.rating)}
                      <span className="text-content-muted">{'☆'.repeat(5 - review.rating)}</span>
                    </span>
                    <Link
                      href={`/app/orders/${review.orderId}`}
                      className="text-body-sm text-ember-600 underline"
                    >
                      Order #{review.orderNumber}
                    </Link>
                    <span className="text-caption text-content-muted">{review.tableName}</span>
                  </div>
                  <span className="text-caption text-content-muted">
                    {new Date(review.createdAt).toLocaleString()}
                  </span>
                </div>

                {review.comment ? <p className="mt-2 text-body-sm">{review.comment}</p> : null}

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {review.foodRating ? (
                    <span className="text-caption text-content-muted">
                      Food {review.foodRating}/5
                    </span>
                  ) : null}
                  {review.serviceRating ? (
                    <span className="text-caption text-content-muted">
                      Service {review.serviceRating}/5
                    </span>
                  ) : null}
                  {review.complaintCategory ? (
                    <Badge tone="warning">
                      {categoryLabels[review.complaintCategory] ?? review.complaintCategory}
                    </Badge>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </ResourceState>

      <SurfaceNotice tone="info" title="Following up" className="mt-6">
        Replying to a review and marking it resolved is planned for the operations milestone; this
        screen is read-only for now.
      </SurfaceNotice>
    </div>
  );
}
