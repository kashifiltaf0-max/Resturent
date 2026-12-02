/**
 * The guest surface: what a scanned QR code resolves to, and the menu served at that table.
 *
 * Neither route takes a session, and neither accepts an organization id. The only input is the token
 * printed on the table, and the two `security definer` functions behind them (migration 0004) return
 * exactly one row for a token that exists and nothing otherwise. That is what keeps guests from
 * enumerating restaurants while still letting them read a menu without signing in.
 */
import { ErrorEnvelope, PublicMenuSchema, TableScanSchema } from '@restaurant-os/contracts';
import {
  branchOperatingHours,
  branchProductOverrides,
  branches,
  queryRows,
  restaurants,
} from '@restaurant-os/database';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { AppError } from '../../platform/errors/app-error';
import { formatMoney, parseMoney } from '../../platform/money';
import { hashToken } from '../../platform/auth/tokens';
import type { MenuSnapshot } from './menus.service';

const errors = {
  404: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

const tokenParams = {
  type: 'object',
  properties: { token: { type: 'string', minLength: 8, maxLength: 128 } },
  required: ['token'],
} as const;

interface QrRow {
  qr_code_id: string;
  organization_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_slug: string;
  branch_id: string;
  branch_name: string;
  branch_city: string | null;
  table_id: string;
  table_name: string;
  table_code: string;
  table_seats: number;
  seating_area: string | null;
}

export async function publicRoutes(app: FastifyInstance): Promise<void> {
  const db = () => app.database!.db;

  async function resolveScan(token: string): Promise<QrRow> {
    const rows = await queryRows<QrRow>(
      db(),
      sql`select * from app.table_qr_by_token(${hashToken(token)})`,
    );
    const row = rows[0];
    // Unknown, revoked and archived all look identical to a guest: the code simply does not work.
    if (!row) throw AppError.notFound('This QR code is no longer active.');
    return row;
  }

  app.get(
    '/public/tables/:token',
    {
      schema: {
        tags: ['Public'],
        summary: 'Resolve a table QR code',
        params: tokenParams,
        response: { 200: TableScanSchema, ...errors },
      },
    },
    async (request) => {
      const { token } = request.params as { token: string };
      const scan = await resolveScan(token);
      return {
        qrCodeId: scan.qr_code_id,
        restaurant: {
          id: scan.restaurant_id,
          name: scan.restaurant_name,
          slug: scan.restaurant_slug,
        },
        branch: { id: scan.branch_id, name: scan.branch_name, city: scan.branch_city },
        table: {
          id: scan.table_id,
          name: scan.table_name,
          code: scan.table_code,
          seats: Number(scan.table_seats),
        },
      };
    },
  );

  app.get(
    '/public/tables/:token/menu',
    {
      schema: {
        tags: ['Public'],
        summary: 'The published menu at this table',
        params: tokenParams,
        response: { 200: PublicMenuSchema, ...errors },
      },
    },
    async (request) => {
      const { token } = request.params as { token: string };
      const scan = await resolveScan(token);

      const published = await queryRows<{
        organization_id: string;
        restaurant_id: string;
        branch_id: string;
        menu_id: string;
        menu_name: string;
        version_id: string;
        version: number;
        published_at: string;
        snapshot: MenuSnapshot;
      }>(db(), sql`select * from app.published_menu_for_branch(${scan.branch_id}::uuid)`);

      const row = published[0];
      // A branch with no published menu is "not ready", not an error: the guest still gets the
      // restaurant's name and a clear message on the page.
      if (!row) {
        throw AppError.notFound('This restaurant has not published a menu yet.');
      }

      const snapshot = row.snapshot;
      const [restaurant] = await db()
        .select()
        .from(restaurants)
        .where(and(eq(restaurants.id, scan.restaurant_id), isNull(restaurants.deletedAt)))
        .limit(1);

      const overrides = await db()
        .select()
        .from(branchProductOverrides)
        .where(eq(branchProductOverrides.branchId, scan.branch_id));
      const overrideByProduct = new Map(
        overrides.map((override) => [override.productId, override]),
      );

      const hours = await db()
        .select()
        .from(branchOperatingHours)
        .where(eq(branchOperatingHours.branchId, scan.branch_id));

      const [branch] = await db()
        .select()
        .from(branches)
        .where(eq(branches.id, scan.branch_id))
        .limit(1);

      return {
        restaurant: {
          id: scan.restaurant_id,
          name: scan.restaurant_name,
          slug: scan.restaurant_slug,
          cuisine: restaurant?.cuisine ?? null,
          description: restaurant?.description ?? null,
          logoUrl: restaurant?.logoAssetId ? `/api/v1/assets/${restaurant.logoAssetId}` : null,
        },
        branch: {
          id: scan.branch_id,
          name: scan.branch_name,
          city: scan.branch_city,
          isOpenNow: isOpenNow(hours, branch?.timezone ?? 'UTC'),
        },
        table: { id: scan.table_id, name: scan.table_name, code: scan.table_code },
        menu: {
          id: row.menu_id,
          name: row.menu_name,
          version: Number(row.version),
          publishedAt: new Date(row.published_at).toISOString(),
        },
        currency: snapshot.currency ?? 'USD',
        categories: snapshot.categories
          .map((category) => ({
            id: category.id,
            name: category.name,
            description: category.description,
            items: category.items
              .filter((item) => {
                const override = overrideByProduct.get(item.productId);
                return override ? override.isVisible : true;
              })
              .map((item) => {
                const override = overrideByProduct.get(item.productId);
                return {
                  id: item.productId,
                  name: item.name,
                  description: item.description,
                  price: formatMoney(parseMoney(override?.price ?? item.price)),
                  isAvailable: override ? override.isAvailable : true,
                  imageUrl: item.imageAssetId ? `/api/v1/assets/${item.imageAssetId}` : null,
                  variants: item.variants,
                  modifierGroups: item.modifierGroups,
                };
              }),
          }))
          // A branch that hides every item of a section should not show an empty heading.
          .filter((category) => category.items.length > 0),
      };
    },
  );
}

/** Same rule as the branch settings endpoint, evaluated against the branch's own clock. */
function isOpenNow(
  hours: {
    dayOfWeek: number;
    isClosed: boolean;
    opensAt: string | null;
    closesAt: string | null;
  }[],
  timezone: string,
): boolean {
  if (hours.length === 0) return false;
  let now = new Date();
  try {
    now = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
  } catch {
    // An unknown timezone falls back to UTC rather than failing the menu.
  }
  const day = hours.find((entry) => entry.dayOfWeek === now.getDay());
  if (!day || day.isClosed || !day.opensAt || !day.closesAt) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const [openHour, openMinute] = day.opensAt.split(':').map(Number);
  const [closeHour, closeMinute] = day.closesAt.split(':').map(Number);
  return minutes >= openHour! * 60 + openMinute! && minutes < closeHour! * 60 + closeMinute!;
}
