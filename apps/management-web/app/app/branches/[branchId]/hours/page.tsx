'use client';

import type { OperatingHoursResponse } from '@restaurant-os/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from '@restaurant-os/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { PageHeader } from '@/components/app-shell';
import { ResourceState } from '@/components/restaurant-context';
import { Result } from '@/components/ui-bits';
import { useAuth } from '@/lib/auth-provider';
import { api, ApiError } from '@/lib/api';
import { useResource } from '@/lib/use-resource';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Operating hours (screen 4). */
export default function HoursPage() {
  const params = useParams<{ branchId: string }>();
  const hours = useResource(
    () => api.get<OperatingHoursResponse>(`/branches/${params.branchId}/operating-hours`),
    [params.branchId],
  );

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Opening hours"
        description="Evaluated in the branch timezone. Guests see whether you are open right now."
        actions={
          <Link
            href={`/app/branches/${params.branchId}/settings`}
            className="text-body-sm underline underline-offset-2"
          >
            Branch settings
          </Link>
        }
      />
      <ResourceState loading={hours.loading} error={hours.error}>
        {hours.data ? (
          <HoursForm
            key={hours.data.days
              .map((day) => `${day.isClosed}${day.opensAt}${day.closesAt}`)
              .join('|')}
            branchId={params.branchId}
            initial={hours.data}
            onSaved={hours.reload}
          />
        ) : null}
      </ResourceState>
    </div>
  );
}

function HoursForm({
  branchId,
  initial,
  onSaved,
}: {
  branchId: string;
  initial: OperatingHoursResponse;
  onSaved: () => Promise<void>;
}) {
  const { can } = useAuth();
  const editable = can('branch.update');
  const [days, setDays] = useState(initial.days);
  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api.put(`/branches/${branchId}/operating-hours`, { days });
      await onSaved();
      setState({ busy: false, notice: 'Opening hours saved.' });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'Could not save.',
      });
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Result error={state.error} notice={state.notice} />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>Week</CardTitle>
            <Badge tone={initial.isOpenNow ? 'success' : 'neutral'}>
              {initial.isOpenNow ? 'open now' : 'closed now'}
            </Badge>
          </div>
          <CardDescription>{initial.timezone}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {days.map((day, index) => (
            <div key={day.dayOfWeek} className="flex flex-wrap items-center gap-3">
              <span className="w-24 text-body-sm">{DAYS[day.dayOfWeek]}</span>
              <label className="flex items-center gap-2 text-caption">
                <input
                  type="checkbox"
                  checked={!day.isClosed}
                  disabled={!editable}
                  onChange={(event) => {
                    const next = [...days];
                    next[index] = {
                      ...day,
                      isClosed: !event.target.checked,
                      opensAt: day.opensAt ?? '09:00',
                      closesAt: day.closesAt ?? '22:00',
                    };
                    setDays(next);
                  }}
                />
                open
              </label>
              <Input
                aria-label={`${DAYS[day.dayOfWeek]} opening time`}
                type="time"
                value={day.opensAt ?? ''}
                disabled={!editable || day.isClosed}
                onChange={(event) => {
                  const next = [...days];
                  next[index] = { ...day, opensAt: event.target.value || null };
                  setDays(next);
                }}
                className="h-9 w-32"
              />
              <span className="text-caption text-content-muted">to</span>
              <Input
                aria-label={`${DAYS[day.dayOfWeek]} closing time`}
                type="time"
                value={day.closesAt ?? ''}
                disabled={!editable || day.isClosed}
                onChange={(event) => {
                  const next = [...days];
                  next[index] = { ...day, closesAt: event.target.value || null };
                  setDays(next);
                }}
                className="h-9 w-32"
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <Button type="submit" loading={state.busy} disabled={!editable} className="self-start">
        Save hours
      </Button>
    </form>
  );
}
