'use client';

import type { DiningTable, FloorPlan, SeatingArea } from '@restaurant-os/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Select,
  SurfaceNotice,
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

/** Floor and table management (screen 5). */
export default function FloorPage() {
  const params = useParams<{ branchId: string }>();
  const { can } = useAuth();
  const floor = useResource(
    () => api.get<FloorPlan>(`/branches/${params.branchId}/floor`),
    [params.branchId],
  );

  const [state, setState] = useState<{ error?: string; notice?: string; busy: boolean }>({
    busy: false,
  });
  const [areaName, setAreaName] = useState('');
  const [table, setTable] = useState({ name: '', code: '', seats: '4', seatingAreaId: '' });

  const editable = can('table.manage');

  async function run(action: () => Promise<unknown>, notice: string) {
    setState({ busy: true });
    try {
      await action();
      await floor.reload();
      setState({ busy: false, notice });
    } catch (caught) {
      setState({
        busy: false,
        error: caught instanceof ApiError ? caught.message : 'That did not work.',
      });
    }
  }

  const plan = floor.data;
  const unassigned = (plan?.tables ?? []).filter((entry) => !entry.seatingAreaId);

  return (
    <div>
      <PageHeader
        title="Floor and tables"
        description="Seating areas group tables; every table gets its own QR code."
        actions={
          <Link
            href={`/app/branches/${params.branchId}/qr-codes`}
            className="text-body-sm underline underline-offset-2"
          >
            QR codes
          </Link>
        }
      />

      <Result error={state.error} notice={state.notice} />

      <ResourceState loading={floor.loading} error={floor.error}>
        {plan ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
            <div className="flex flex-col gap-3">
              {plan.areas.length === 0 && plan.tables.length === 0 ? (
                <SurfaceNotice tone="info" title="No floor plan yet">
                  Add a seating area, then add tables to it.
                </SurfaceNotice>
              ) : null}

              {plan.areas.map((area) => (
                <AreaCard
                  key={area.id}
                  area={area}
                  tables={plan.tables.filter((entry) => entry.seatingAreaId === area.id)}
                  areas={plan.areas}
                  editable={editable}
                  busy={state.busy}
                  onRun={run}
                />
              ))}

              {unassigned.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Unassigned tables</CardTitle>
                    <CardDescription>Tables that belong to no seating area yet.</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col divide-y divide-border-subtle">
                    {unassigned.map((entry) => (
                      <TableRow
                        key={entry.id}
                        table={entry}
                        areas={plan.areas}
                        editable={editable}
                        busy={state.busy}
                        onRun={run}
                      />
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </div>

            {editable ? (
              <div className="flex flex-col gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle>New seating area</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <form
                      className="flex flex-col gap-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void run(
                          () =>
                            api.post(`/branches/${params.branchId}/seating-areas`, {
                              name: areaName.trim(),
                            }),
                          'Seating area added.',
                        ).then(() => setAreaName(''));
                      }}
                    >
                      <Field label="Name" required>
                        {(props) => (
                          <Input
                            {...props}
                            value={areaName}
                            onChange={(event) => setAreaName(event.target.value)}
                            placeholder="Terrace"
                            required
                          />
                        )}
                      </Field>
                      <Button type="submit" size="sm" loading={state.busy}>
                        Add area
                      </Button>
                    </form>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>New table</CardTitle>
                    <CardDescription>
                      The code appears in the QR URL, so keep it short.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form
                      className="flex flex-col gap-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void run(
                          () =>
                            api.post(`/branches/${params.branchId}/tables`, {
                              name: table.name.trim(),
                              code: table.code.trim().toUpperCase(),
                              seats: Number(table.seats) || 1,
                              seatingAreaId: table.seatingAreaId || null,
                            }),
                          'Table added.',
                        ).then(() =>
                          setTable({ name: '', code: '', seats: '4', seatingAreaId: '' }),
                        );
                      }}
                    >
                      <Field label="Name" required>
                        {(props) => (
                          <Input
                            {...props}
                            value={table.name}
                            onChange={(event) => setTable({ ...table, name: event.target.value })}
                            placeholder="T12"
                            required
                          />
                        )}
                      </Field>
                      <Field label="Code" required hint="Letters, digits and dashes.">
                        {(props) => (
                          <Input
                            {...props}
                            value={table.code}
                            onChange={(event) => setTable({ ...table, code: event.target.value })}
                            placeholder="T12"
                            pattern="[A-Za-z0-9-]+"
                            required
                          />
                        )}
                      </Field>
                      <Field label="Seats">
                        {(props) => (
                          <Input
                            {...props}
                            type="number"
                            min={1}
                            max={40}
                            value={table.seats}
                            onChange={(event) => setTable({ ...table, seats: event.target.value })}
                          />
                        )}
                      </Field>
                      <Field label="Seating area">
                        {(props) => (
                          <Select
                            {...props}
                            value={table.seatingAreaId}
                            onChange={(event) =>
                              setTable({ ...table, seatingAreaId: event.target.value })
                            }
                          >
                            <option value="">Unassigned</option>
                            {plan.areas.map((area) => (
                              <option key={area.id} value={area.id}>
                                {area.name}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                      <Button type="submit" size="sm" loading={state.busy}>
                        Add table
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              </div>
            ) : null}
          </div>
        ) : null}
      </ResourceState>
    </div>
  );
}

function AreaCard({
  area,
  tables,
  areas,
  editable,
  busy,
  onRun,
}: {
  area: SeatingArea;
  tables: DiningTable[];
  areas: SeatingArea[];
  editable: boolean;
  busy: boolean;
  onRun: (action: () => Promise<unknown>, notice: string) => Promise<void>;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle>{area.name}</CardTitle>
            <Badge tone="neutral">{area.tableCount} tables</Badge>
          </div>
          {editable ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                void onRun(() => api.delete(`/seating-areas/${area.id}`), 'Seating area removed.')
              }
            >
              Remove area
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col divide-y divide-border-subtle">
        {tables.length === 0 ? (
          <p className="text-caption text-content-muted">No tables in this area.</p>
        ) : (
          tables.map((entry) => (
            <TableRow
              key={entry.id}
              table={entry}
              areas={areas}
              editable={editable}
              busy={busy}
              onRun={onRun}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}

function TableRow({
  table,
  areas,
  editable,
  busy,
  onRun,
}: {
  table: DiningTable;
  areas: SeatingArea[];
  editable: boolean;
  busy: boolean;
  onRun: (action: () => Promise<unknown>, notice: string) => Promise<void>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-2 text-body-sm">
      <span className="min-w-24 flex-1">
        {table.name}
        <span className="ml-2 text-caption text-content-muted">
          {table.code} · {table.seats} seats
        </span>
      </span>
      <Badge
        tone={
          table.status === 'available'
            ? 'success'
            : table.status === 'occupied'
              ? 'info'
              : 'warning'
        }
      >
        {table.status}
      </Badge>
      {editable ? (
        <>
          <Select
            aria-label={`Seating area for ${table.name}`}
            className="h-8 w-32"
            value={table.seatingAreaId ?? ''}
            onChange={(event) =>
              void onRun(
                () =>
                  api.patch(`/tables/${table.id}`, {
                    seatingAreaId: event.target.value || null,
                  }),
                'Table moved.',
              )
            }
          >
            <option value="">Unassigned</option>
            {areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            variant="ghost"
            loading={busy}
            onClick={() => void onRun(() => api.delete(`/tables/${table.id}`), 'Table removed.')}
          >
            Remove
          </Button>
        </>
      ) : null}
    </div>
  );
}
