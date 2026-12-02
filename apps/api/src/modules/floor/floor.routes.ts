/**
 * The physical branch: settings, opening hours, seating areas, tables and their QR codes.
 *
 * Branch-scoped roles are honoured on every route (`assertBranchAccess`): someone assigned to one site
 * cannot see or change another site's floor, even inside the same organization.
 */
import {
  BranchSettingsSchema,
  CreateDiningTableRequestSchema,
  CreateSeatingAreaRequestSchema,
  DiningTableSchema,
  ErrorEnvelope,
  FloorPlanSchema,
  OperatingHoursResponseSchema,
  QrCodeListResponseSchema,
  QrCodeSchema,
  SeatingAreaSchema,
  UpdateBranchSettingsRequestSchema,
  UpdateDiningTableRequestSchema,
  UpdateOperatingHoursRequestSchema,
} from '@restaurant-os/contracts';
import {
  branchOperatingHours,
  branchSettings,
  branches,
  diningTables,
  menus,
  seatingAreas,
  tableQrCodes,
} from '@restaurant-os/database';
import { and, asc, count, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import QRCode from 'qrcode';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import {
  assertBranchAccess,
  requireOrganization,
  type AuthContext,
} from '../../platform/http/context';
import { createQrToken, hashToken } from '../../platform/auth/tokens';

const errors = {
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  409: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

const branchParams = {
  type: 'object',
  properties: { branchId: { type: 'string', format: 'uuid' } },
  required: ['branchId'],
} as const;

const tableParams = {
  type: 'object',
  properties: { tableId: { type: 'string', format: 'uuid' } },
  required: ['tableId'],
} as const;

const areaParams = {
  type: 'object',
  properties: { areaId: { type: 'string', format: 'uuid' } },
  required: ['areaId'],
} as const;

const qrParams = {
  type: 'object',
  properties: { qrCodeId: { type: 'string', format: 'uuid' } },
  required: ['qrCodeId'],
} as const;

export async function floorRoutes(app: FastifyInstance): Promise<void> {
  const db = () => app.database!.db;

  /** Resolves a branch inside the caller's tenant and branch scope, or throws 404. */
  async function branchInScope(auth: AuthContext | null, branchId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(branches)
      .where(and(eq(branches.id, branchId), isNull(branches.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested branch was not found.');
    }
    assertBranchAccess(auth!, branchId);
    return row;
  }

  /* ------------------------------------------------------------------------------------------
   * Branch settings
   * ---------------------------------------------------------------------------------------- */

  app.get(
    '/branches/:branchId/settings',
    {
      preHandler: [app.authenticate, app.authorize('branch.read')],
      schema: {
        tags: ['Branches'],
        summary: 'Branch settings',
        params: branchParams,
        response: { 200: BranchSettingsSchema, ...errors },
      },
    },
    async (request) => {
      const { branchId } = request.params as { branchId: string };
      const branch = await branchInScope(request.auth, branchId);

      const [row] = await db()
        .select()
        .from(branchSettings)
        .where(eq(branchSettings.branchId, branchId))
        .limit(1);

      // No row yet is not an error: the defaults are what the branch actually behaves like.
      return row
        ? serializeSettings(row, branch.timezone)
        : defaultSettings(branchId, branch.timezone);
    },
  );

  app.patch(
    '/branches/:branchId/settings',
    {
      preHandler: [app.authenticate, app.authorize('branch.update')],
      schema: {
        tags: ['Branches'],
        summary: 'Update branch settings',
        params: branchParams,
        body: UpdateBranchSettingsRequestSchema,
        response: { 200: BranchSettingsSchema, ...errors },
      },
    },
    async (request) => {
      const { branchId } = request.params as { branchId: string };
      const branch = await branchInScope(request.auth, branchId);
      const body = request.body as Partial<{
        timezone: string;
        acceptsDineIn: boolean;
        acceptsTakeaway: boolean;
        acceptsDelivery: boolean;
        qrOrderingEnabled: boolean;
        requireTableSession: boolean;
        autoAcceptOrders: boolean;
        serviceChargeRate: string;
        serviceChargeTaxable: boolean;
        menuId: string | null;
        receiptFooter: string | null;
      }>;

      if (body.timezone !== undefined) assertTimezone(body.timezone);

      // Hours are evaluated in this zone, so a wrong zone silently shifts every "open now" answer.
      if (body.timezone !== undefined && body.timezone !== branch.timezone) {
        await db()
          .update(branches)
          .set({ timezone: body.timezone, updatedAt: new Date() })
          .where(eq(branches.id, branchId));
      }

      if (body.menuId) {
        const [menu] = await db()
          .select({ id: menus.id, restaurantId: menus.restaurantId })
          .from(menus)
          .where(and(eq(menus.id, body.menuId), isNull(menus.deletedAt)))
          .limit(1);
        if (!menu || menu.restaurantId !== branch.restaurantId) {
          throw AppError.validation('The request payload is invalid.', [
            { path: 'menuId', message: 'That menu belongs to another restaurant.' },
          ]);
        }
      }

      const [row] = await db()
        .insert(branchSettings)
        .values({
          organizationId: branch.organizationId,
          branchId,
          ...(body.acceptsDineIn !== undefined ? { acceptsDineIn: body.acceptsDineIn } : {}),
          ...(body.acceptsTakeaway !== undefined ? { acceptsTakeaway: body.acceptsTakeaway } : {}),
          ...(body.acceptsDelivery !== undefined ? { acceptsDelivery: body.acceptsDelivery } : {}),
          ...(body.qrOrderingEnabled !== undefined
            ? { qrOrderingEnabled: body.qrOrderingEnabled }
            : {}),
          ...(body.requireTableSession !== undefined
            ? { requireTableSession: body.requireTableSession }
            : {}),
          ...(body.autoAcceptOrders !== undefined
            ? { autoAcceptOrders: body.autoAcceptOrders }
            : {}),
          ...(body.serviceChargeRate !== undefined
            ? { serviceChargeRate: body.serviceChargeRate }
            : {}),
          ...(body.serviceChargeTaxable !== undefined
            ? { serviceChargeTaxable: body.serviceChargeTaxable }
            : {}),
          ...(body.menuId !== undefined ? { menuId: body.menuId } : {}),
          ...(body.receiptFooter !== undefined ? { receiptFooter: body.receiptFooter } : {}),
        })
        .onConflictDoUpdate({
          target: branchSettings.branchId,
          set: {
            ...(body.acceptsDineIn !== undefined ? { acceptsDineIn: body.acceptsDineIn } : {}),
            ...(body.acceptsTakeaway !== undefined
              ? { acceptsTakeaway: body.acceptsTakeaway }
              : {}),
            ...(body.acceptsDelivery !== undefined
              ? { acceptsDelivery: body.acceptsDelivery }
              : {}),
            ...(body.qrOrderingEnabled !== undefined
              ? { qrOrderingEnabled: body.qrOrderingEnabled }
              : {}),
            ...(body.requireTableSession !== undefined
              ? { requireTableSession: body.requireTableSession }
              : {}),
            ...(body.autoAcceptOrders !== undefined
              ? { autoAcceptOrders: body.autoAcceptOrders }
              : {}),
            ...(body.serviceChargeRate !== undefined
              ? { serviceChargeRate: body.serviceChargeRate }
              : {}),
            ...(body.serviceChargeTaxable !== undefined
              ? { serviceChargeTaxable: body.serviceChargeTaxable }
              : {}),
            ...(body.menuId !== undefined ? { menuId: body.menuId } : {}),
            ...(body.receiptFooter !== undefined ? { receiptFooter: body.receiptFooter } : {}),
            updatedAt: new Date(),
          },
        })
        .returning();

      await recordAudit(db(), {
        organizationId: branch.organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'branch.settings_updated',
        targetType: 'branch',
        targetId: branchId,
        after: {
          serviceChargeRate: row!.serviceChargeRate,
          menuId: row!.menuId,
          timezone: body.timezone ?? branch.timezone,
        },
        ...requestOrigin(request),
      });

      return serializeSettings(row!, body.timezone ?? branch.timezone);
    },
  );

  /* ------------------------------------------------------------------------------------------
   * Opening hours
   * ---------------------------------------------------------------------------------------- */

  app.get(
    '/branches/:branchId/operating-hours',
    {
      preHandler: [app.authenticate, app.authorize('branch.read')],
      schema: {
        tags: ['Branches'],
        summary: 'Opening hours',
        params: branchParams,
        response: { 200: OperatingHoursResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { branchId } = request.params as { branchId: string };
      const branch = await branchInScope(request.auth, branchId);

      const rows = await db()
        .select()
        .from(branchOperatingHours)
        .where(eq(branchOperatingHours.branchId, branchId))
        .orderBy(asc(branchOperatingHours.dayOfWeek));

      const byDay = new Map(rows.map((row) => [row.dayOfWeek, row]));
      const days = Array.from({ length: 7 }, (_, dayOfWeek) => {
        const row = byDay.get(dayOfWeek);
        return {
          dayOfWeek,
          // A branch with no hours configured is closed on that day rather than open by accident.
          isClosed: row ? row.isClosed : true,
          opensAt: row?.opensAt ? row.opensAt.slice(0, 5) : null,
          closesAt: row?.closesAt ? row.closesAt.slice(0, 5) : null,
        };
      });

      return {
        branchId,
        timezone: branch.timezone,
        days,
        isOpenNow: isOpenNow(days, branch.timezone),
      };
    },
  );

  app.put(
    '/branches/:branchId/operating-hours',
    {
      preHandler: [app.authenticate, app.authorize('branch.update')],
      schema: {
        tags: ['Branches'],
        summary: 'Replace the week of opening hours',
        params: branchParams,
        body: UpdateOperatingHoursRequestSchema,
        response: { 200: OperatingHoursResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { branchId } = request.params as { branchId: string };
      const branch = await branchInScope(request.auth, branchId);
      const { days } = request.body as {
        days: {
          dayOfWeek: number;
          isClosed: boolean;
          opensAt: string | null;
          closesAt: string | null;
        }[];
      };

      for (const day of days) {
        if (!day.isClosed && (!day.opensAt || !day.closesAt)) {
          throw AppError.validation('The request payload is invalid.', [
            {
              path: `days[${day.dayOfWeek}].opensAt`,
              message: 'An open day needs both an opening and a closing time.',
            },
          ]);
        }
        if (!day.isClosed && day.opensAt && day.closesAt && day.opensAt >= day.closesAt) {
          throw AppError.validation('The request payload is invalid.', [
            {
              path: `days[${day.dayOfWeek}].closesAt`,
              message:
                'Closing time must be after opening time (overnight service is a later feature).',
            },
          ]);
        }
      }

      await db().transaction(async (tx) => {
        await tx.delete(branchOperatingHours).where(eq(branchOperatingHours.branchId, branchId));
        await tx.insert(branchOperatingHours).values(
          days.map((day) => ({
            organizationId: branch.organizationId,
            branchId,
            dayOfWeek: day.dayOfWeek,
            isClosed: day.isClosed,
            opensAt: day.isClosed ? null : day.opensAt,
            closesAt: day.isClosed ? null : day.closesAt,
          })),
        );
      });

      await recordAudit(db(), {
        organizationId: branch.organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'branch.hours_updated',
        targetType: 'branch',
        targetId: branchId,
        after: { openDays: days.filter((day) => !day.isClosed).length },
        ...requestOrigin(request),
      });

      const ordered = [...days].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
      return {
        branchId,
        timezone: branch.timezone,
        days: ordered,
        isOpenNow: isOpenNow(ordered, branch.timezone),
      };
    },
  );

  /* ------------------------------------------------------------------------------------------
   * Floor: seating areas and tables
   * ---------------------------------------------------------------------------------------- */

  app.get(
    '/branches/:branchId/floor',
    {
      preHandler: [app.authenticate, app.authorize('table.read')],
      schema: {
        tags: ['Floor'],
        summary: 'Seating areas and tables',
        params: branchParams,
        response: { 200: FloorPlanSchema, ...errors },
      },
    },
    async (request) => {
      const { branchId } = request.params as { branchId: string };
      await branchInScope(request.auth, branchId);
      return loadFloor(branchId);
    },
  );

  app.post(
    '/branches/:branchId/seating-areas',
    {
      preHandler: [app.authenticate, app.authorize('table.manage')],
      schema: {
        tags: ['Floor'],
        summary: 'Create a seating area',
        params: branchParams,
        body: CreateSeatingAreaRequestSchema,
        response: { 201: SeatingAreaSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { branchId } = request.params as { branchId: string };
      const branch = await branchInScope(request.auth, branchId);
      const body = request.body as { name: string; sortOrder?: number; isActive?: boolean };

      const [created] = await db()
        .insert(seatingAreas)
        .values({
          organizationId: branch.organizationId,
          branchId,
          name: body.name.trim(),
          sortOrder: body.sortOrder ?? 0,
          isActive: body.isActive ?? true,
        })
        .returning();

      await recordAudit(db(), {
        organizationId: branch.organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'seating_area.created',
        targetType: 'seating_area',
        targetId: created!.id,
        after: { name: created!.name },
        ...requestOrigin(request),
      });

      return reply.code(201).send({
        id: created!.id,
        branchId,
        name: created!.name,
        sortOrder: created!.sortOrder,
        isActive: created!.isActive,
        tableCount: 0,
      });
    },
  );

  app.patch(
    '/seating-areas/:areaId',
    {
      preHandler: [app.authenticate, app.authorize('table.manage')],
      schema: {
        tags: ['Floor'],
        summary: 'Update a seating area',
        params: areaParams,
        body: CreateSeatingAreaRequestSchema,
        response: { 200: SeatingAreaSchema, ...errors },
      },
    },
    async (request) => {
      const { areaId } = request.params as { areaId: string };
      await areaInScope(request.auth, areaId);
      const body = request.body as { name: string; sortOrder?: number; isActive?: boolean };

      const [updated] = await db()
        .update(seatingAreas)
        .set({
          name: body.name.trim(),
          ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        })
        .where(eq(seatingAreas.id, areaId))
        .returning();

      const [{ value } = { value: 0 }] = await db()
        .select({ value: count(diningTables.id) })
        .from(diningTables)
        .where(and(eq(diningTables.seatingAreaId, areaId), isNull(diningTables.deletedAt)));

      return {
        id: updated!.id,
        branchId: updated!.branchId,
        name: updated!.name,
        sortOrder: updated!.sortOrder,
        isActive: updated!.isActive,
        tableCount: Number(value),
      };
    },
  );

  app.delete(
    '/seating-areas/:areaId',
    {
      preHandler: [app.authenticate, app.authorize('table.manage')],
      schema: {
        tags: ['Floor'],
        summary: 'Remove a seating area',
        params: areaParams,
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { areaId } = request.params as { areaId: string };
      const area = await areaInScope(request.auth, areaId);

      // Tables survive their area: they are physical objects, the zone label is not.
      await db().transaction(async (tx) => {
        await tx
          .update(diningTables)
          .set({ seatingAreaId: null })
          .where(eq(diningTables.seatingAreaId, areaId));
        await tx
          .update(seatingAreas)
          .set({ deletedAt: new Date(), isActive: false })
          .where(eq(seatingAreas.id, areaId));
      });

      await recordAudit(db(), {
        organizationId: area.organizationId,
        branchId: area.branchId,
        actorId: request.auth!.userId,
        action: 'seating_area.removed',
        targetType: 'seating_area',
        targetId: areaId,
        before: { name: area.name },
        ...requestOrigin(request),
      });

      return reply.code(204).send();
    },
  );

  app.post(
    '/branches/:branchId/tables',
    {
      preHandler: [app.authenticate, app.authorize('table.manage')],
      schema: {
        tags: ['Floor'],
        summary: 'Create a table',
        params: branchParams,
        body: CreateDiningTableRequestSchema,
        response: { 201: DiningTableSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { branchId } = request.params as { branchId: string };
      const branch = await branchInScope(request.auth, branchId);
      const body = request.body as {
        name: string;
        code: string;
        seats?: number;
        seatingAreaId?: string | null;
        sortOrder?: number;
      };

      if (body.seatingAreaId) {
        const area = await areaInScope(request.auth, body.seatingAreaId);
        if (area.branchId !== branchId) {
          throw AppError.validation('The request payload is invalid.', [
            { path: 'seatingAreaId', message: 'That seating area belongs to another branch.' },
          ]);
        }
      }

      const [existing] = await db()
        .select({ id: diningTables.id })
        .from(diningTables)
        .where(
          and(
            eq(diningTables.branchId, branchId),
            eq(diningTables.code, body.code.trim().toUpperCase()),
            isNull(diningTables.deletedAt),
          ),
        )
        .limit(1);
      if (existing)
        throw AppError.conflict('A table with that code already exists in this branch.');

      const [created] = await db()
        .insert(diningTables)
        .values({
          organizationId: branch.organizationId,
          branchId,
          seatingAreaId: body.seatingAreaId ?? null,
          name: body.name.trim(),
          code: body.code.trim().toUpperCase(),
          seats: body.seats ?? 2,
          sortOrder: body.sortOrder ?? 0,
        })
        .returning();

      await recordAudit(db(), {
        organizationId: branch.organizationId,
        branchId,
        actorId: request.auth!.userId,
        action: 'table.created',
        targetType: 'dining_table',
        targetId: created!.id,
        after: { name: created!.name, code: created!.code },
        ...requestOrigin(request),
      });

      const area = created!.seatingAreaId
        ? await db()
            .select({ name: seatingAreas.name })
            .from(seatingAreas)
            .where(eq(seatingAreas.id, created!.seatingAreaId))
            .limit(1)
        : [];

      return reply.code(201).send({
        id: created!.id,
        branchId,
        seatingAreaId: created!.seatingAreaId,
        seatingAreaName: area[0]?.name ?? null,
        name: created!.name,
        code: created!.code,
        seats: created!.seats,
        status: created!.status,
        sortOrder: created!.sortOrder,
        qrCodeId: null,
      });
    },
  );

  app.patch(
    '/tables/:tableId',
    {
      preHandler: [app.authenticate, app.authorize('table.manage')],
      schema: {
        tags: ['Floor'],
        summary: 'Update a table',
        params: tableParams,
        body: UpdateDiningTableRequestSchema,
        response: { 200: DiningTableSchema, ...errors },
      },
    },
    async (request) => {
      const { tableId } = request.params as { tableId: string };
      const table = await tableInScope(request.auth, tableId);
      const body = request.body as {
        name?: string;
        seats?: number;
        seatingAreaId?: string | null;
        status?: string;
        sortOrder?: number;
      };

      if (body.seatingAreaId) {
        const area = await areaInScope(request.auth, body.seatingAreaId);
        if (area.branchId !== table.branchId) {
          throw AppError.validation('The request payload is invalid.', [
            { path: 'seatingAreaId', message: 'That seating area belongs to another branch.' },
          ]);
        }
      }

      const [updated] = await db()
        .update(diningTables)
        .set({
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.seats !== undefined ? { seats: body.seats } : {}),
          ...(body.seatingAreaId !== undefined ? { seatingAreaId: body.seatingAreaId } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        })
        .where(eq(diningTables.id, tableId))
        .returning();

      const [area] = updated!.seatingAreaId
        ? await db()
            .select({ name: seatingAreas.name })
            .from(seatingAreas)
            .where(eq(seatingAreas.id, updated!.seatingAreaId))
            .limit(1)
        : [undefined];

      const [qr] = await db()
        .select({ id: tableQrCodes.id })
        .from(tableQrCodes)
        .where(and(eq(tableQrCodes.tableId, tableId), eq(tableQrCodes.status, 'active')))
        .limit(1);

      return {
        id: updated!.id,
        branchId: updated!.branchId,
        seatingAreaId: updated!.seatingAreaId,
        seatingAreaName: area?.name ?? null,
        name: updated!.name,
        code: updated!.code,
        seats: updated!.seats,
        status: updated!.status,
        sortOrder: updated!.sortOrder,
        qrCodeId: qr?.id ?? null,
      };
    },
  );

  app.delete(
    '/tables/:tableId',
    {
      preHandler: [app.authenticate, app.authorize('table.manage')],
      schema: {
        tags: ['Floor'],
        summary: 'Remove a table and revoke its QR code',
        params: tableParams,
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { tableId } = request.params as { tableId: string };
      const table = await tableInScope(request.auth, tableId);

      await db().transaction(async (tx) => {
        await tx
          .update(tableQrCodes)
          .set({ status: 'revoked', revokedAt: new Date() })
          .where(and(eq(tableQrCodes.tableId, tableId), eq(tableQrCodes.status, 'active')));
        await tx
          .update(diningTables)
          .set({ deletedAt: new Date(), status: 'inactive' })
          .where(eq(diningTables.id, tableId));
      });

      await recordAudit(db(), {
        organizationId: table.organizationId,
        branchId: table.branchId,
        actorId: request.auth!.userId,
        action: 'table.removed',
        targetType: 'dining_table',
        targetId: tableId,
        before: { name: table.name, code: table.code },
        ...requestOrigin(request),
      });

      return reply.code(204).send();
    },
  );

  /* ------------------------------------------------------------------------------------------
   * QR codes
   * ---------------------------------------------------------------------------------------- */

  app.get(
    '/branches/:branchId/qr-codes',
    {
      preHandler: [app.authenticate, app.authorize('table.read')],
      schema: {
        tags: ['Floor'],
        summary: 'Active QR codes of a branch',
        params: branchParams,
        response: { 200: QrCodeListResponseSchema, ...errors },
      },
    },
    async (request) => {
      const { branchId } = request.params as { branchId: string };
      await branchInScope(request.auth, branchId);

      const rows = await db()
        .select({
          id: tableQrCodes.id,
          tableId: tableQrCodes.tableId,
          label: tableQrCodes.label,
          status: tableQrCodes.status,
          createdAt: tableQrCodes.createdAt,
          tableName: diningTables.name,
          tableCode: diningTables.code,
        })
        .from(tableQrCodes)
        .innerJoin(diningTables, eq(diningTables.id, tableQrCodes.tableId))
        .where(and(eq(tableQrCodes.branchId, branchId), eq(tableQrCodes.status, 'active')))
        .orderBy(asc(diningTables.name));

      // The URL of an existing code is not stored (only its hash is), so it is shown as the rotation
      // endpoint: printing is a deliberate act, and this keeps the token out of every list response.
      return {
        data: rows.map((row) => ({
          id: row.id,
          tableId: row.tableId,
          tableName: row.tableName,
          tableCode: row.tableCode,
          label: row.label,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
          url: '',
        })),
      };
    },
  );

  app.post(
    '/tables/:tableId/qr-code',
    {
      preHandler: [app.authenticate, app.authorize('table.manage')],
      schema: {
        tags: ['Floor'],
        summary: 'Generate (or rotate) a table QR code',
        params: tableParams,
        response: { 201: QrCodeSchema, ...errors },
      },
    },
    async (request, reply) => {
      const { tableId } = request.params as { tableId: string };
      const table = await tableInScope(request.auth, tableId);
      const [branch] = await db()
        .select()
        .from(branches)
        .where(eq(branches.id, table.branchId))
        .limit(1);
      if (!branch) throw AppError.notFound('The requested branch was not found.');

      const token = createQrToken();
      const publicUrl = `${app.config.appPublicUrl.replace(/\/$/, '')}/t/${token}`;

      const created = await db().transaction(async (tx) => {
        // One active code per table: the old one stops working the moment the new one exists.
        await tx
          .update(tableQrCodes)
          .set({ status: 'revoked', revokedAt: new Date() })
          .where(and(eq(tableQrCodes.tableId, tableId), eq(tableQrCodes.status, 'active')));

        const [row] = await tx
          .insert(tableQrCodes)
          .values({
            organizationId: table.organizationId,
            branchId: table.branchId,
            tableId,
            tokenHash: hashToken(token),
            label: `${table.name} · ${branch.name}`,
            createdBy: request.auth!.userId,
          })
          .returning();
        return row!;
      });

      await recordAudit(db(), {
        organizationId: table.organizationId,
        branchId: table.branchId,
        actorId: request.auth!.userId,
        action: 'table.qr_generated',
        targetType: 'table_qr_code',
        targetId: created.id,
        after: { tableCode: table.code },
        ...requestOrigin(request),
      });

      const svg = await QRCode.toString(publicUrl, {
        type: 'svg',
        margin: 1,
        width: 320,
        errorCorrectionLevel: 'M',
      });

      return reply.code(201).send({
        id: created.id,
        tableId,
        tableName: table.name,
        tableCode: table.code,
        label: created.label,
        status: created.status,
        createdAt: created.createdAt.toISOString(),
        url: publicUrl,
        svg,
      });
    },
  );

  app.delete(
    '/qr-codes/:qrCodeId',
    {
      preHandler: [app.authenticate, app.authorize('table.manage')],
      schema: {
        tags: ['Floor'],
        summary: 'Revoke a QR code',
        params: qrParams,
        response: { 204: { type: 'null' }, ...errors },
      },
    },
    async (request, reply) => {
      const { qrCodeId } = request.params as { qrCodeId: string };
      const organizationId = requireOrganization(request.auth);

      const [row] = await db()
        .select()
        .from(tableQrCodes)
        .where(and(eq(tableQrCodes.id, qrCodeId), eq(tableQrCodes.organizationId, organizationId)))
        .limit(1);
      if (!row) throw AppError.notFound('The requested QR code was not found.');
      assertBranchAccess(request.auth!, row.branchId);

      await db()
        .update(tableQrCodes)
        .set({ status: 'revoked', revokedAt: new Date() })
        .where(eq(tableQrCodes.id, qrCodeId));

      await recordAudit(db(), {
        organizationId,
        branchId: row.branchId,
        actorId: request.auth!.userId,
        action: 'table.qr_revoked',
        targetType: 'table_qr_code',
        targetId: qrCodeId,
        ...requestOrigin(request),
      });

      return reply.code(204).send();
    },
  );

  /* ------------------------------------------------------------------------------------------
   * Internal helpers
   * ---------------------------------------------------------------------------------------- */

  async function areaInScope(auth: AuthContext | null, areaId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(seatingAreas)
      .where(and(eq(seatingAreas.id, areaId), isNull(seatingAreas.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested seating area was not found.');
    }
    assertBranchAccess(auth!, row.branchId);
    return row;
  }

  async function tableInScope(auth: AuthContext | null, tableId: string) {
    const organizationId = requireOrganization(auth);
    const [row] = await db()
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.id, tableId), isNull(diningTables.deletedAt)))
      .limit(1);
    if (!row || row.organizationId !== organizationId) {
      throw AppError.notFound('The requested table was not found.');
    }
    assertBranchAccess(auth!, row.branchId);
    return row;
  }

  async function loadFloor(branchId: string) {
    const areaRows = await db()
      .select()
      .from(seatingAreas)
      .where(and(eq(seatingAreas.branchId, branchId), isNull(seatingAreas.deletedAt)))
      .orderBy(asc(seatingAreas.sortOrder), asc(seatingAreas.name));

    const tableRows = await db()
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.branchId, branchId), isNull(diningTables.deletedAt)))
      .orderBy(asc(diningTables.sortOrder), asc(diningTables.name));

    const qrRows = await db()
      .select({ id: tableQrCodes.id, tableId: tableQrCodes.tableId })
      .from(tableQrCodes)
      .where(and(eq(tableQrCodes.branchId, branchId), eq(tableQrCodes.status, 'active')));
    const qrByTable = new Map(qrRows.map((row) => [row.tableId, row.id]));

    const areaNames = new Map(areaRows.map((row) => [row.id, row.name]));
    const tableCounts = new Map<string, number>();
    for (const table of tableRows) {
      if (!table.seatingAreaId) continue;
      tableCounts.set(table.seatingAreaId, (tableCounts.get(table.seatingAreaId) ?? 0) + 1);
    }

    return {
      branchId,
      areas: areaRows.map((row) => ({
        id: row.id,
        branchId: row.branchId,
        name: row.name,
        sortOrder: row.sortOrder,
        isActive: row.isActive,
        tableCount: tableCounts.get(row.id) ?? 0,
      })),
      tables: tableRows.map((row) => ({
        id: row.id,
        branchId: row.branchId,
        seatingAreaId: row.seatingAreaId,
        seatingAreaName: row.seatingAreaId ? (areaNames.get(row.seatingAreaId) ?? null) : null,
        name: row.name,
        code: row.code,
        seats: row.seats,
        status: row.status,
        sortOrder: row.sortOrder,
        qrCodeId: qrByTable.get(row.id) ?? null,
      })),
    };
  }
}

type SettingsRow = typeof branchSettings.$inferSelect;

function serializeSettings(row: SettingsRow, timezone: string) {
  return {
    branchId: row.branchId,
    timezone,
    acceptsDineIn: row.acceptsDineIn,
    acceptsTakeaway: row.acceptsTakeaway,
    acceptsDelivery: row.acceptsDelivery,
    qrOrderingEnabled: row.qrOrderingEnabled,
    requireTableSession: row.requireTableSession,
    autoAcceptOrders: row.autoAcceptOrders,
    serviceChargeRate: row.serviceChargeRate,
    serviceChargeTaxable: row.serviceChargeTaxable,
    menuId: row.menuId,
    receiptFooter: row.receiptFooter,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function defaultSettings(branchId: string, timezone: string) {
  return {
    branchId,
    timezone,
    acceptsDineIn: true,
    acceptsTakeaway: true,
    acceptsDelivery: false,
    qrOrderingEnabled: true,
    requireTableSession: true,
    autoAcceptOrders: false,
    serviceChargeRate: '0.000000',
    serviceChargeTaxable: true,
    menuId: null,
    receiptFooter: null,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Rejects a timezone the runtime cannot resolve.
 *
 * `Intl` is the honest oracle here: it knows exactly the zones that `isOpenNow` can evaluate, so the
 * two can never disagree about what a valid zone is.
 */
function assertTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    throw AppError.validation('The request payload is invalid.', [
      { path: 'timezone', message: `"${timezone}" is not a known IANA timezone.` },
    ]);
  }
}

/**
 * Whether a branch is open right now, in its own timezone.
 *
 * Deliberately simple: same-day windows only, matching the validation above. Overnight service (a bar
 * closing at 02:00) is a real requirement but needs its own rules, and pretending a wrap-around works
 * would be worse than not offering it yet.
 */
function isOpenNow(
  days: { dayOfWeek: number; isClosed: boolean; opensAt: string | null; closesAt: string | null }[],
  timezone: string,
): boolean {
  let now: Date;
  try {
    now = new Date(new Date().toLocaleString('en-US', { timeZone: timezone }));
  } catch {
    now = new Date();
  }
  const day = days.find((entry) => entry.dayOfWeek === now.getDay());
  if (!day || day.isClosed || !day.opensAt || !day.closesAt) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const [openHour, openMinute] = day.opensAt.split(':').map(Number);
  const [closeHour, closeMinute] = day.closesAt.split(':').map(Number);
  return minutes >= openHour! * 60 + openMinute! && minutes < closeHour! * 60 + closeMinute!;
}
