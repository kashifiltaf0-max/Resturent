/**
 * Image assets.
 *
 * Uploads are accepted as a raw body (`Content-Type: image/png` etc.), not multipart: one file, one
 * request, no parser dependency. The bytes are validated by their magic number, not by the declared
 * content type — a `.png` that is really an HTML document must not become a stored asset that the
 * browser later renders.
 *
 * Files are written under a content-addressed name derived from their SHA-256, so two people
 * uploading the same photo store one file, and no user-supplied path ever reaches the filesystem.
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { AssetSchema, ErrorEnvelope } from '@restaurant-os/contracts';
import { assets } from '@restaurant-os/database';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { recordAudit, requestOrigin } from '../../platform/audit/record';
import { AppError } from '../../platform/errors/app-error';
import { requireOrganization } from '../../platform/http/context';

const errors = {
  401: ErrorEnvelope,
  403: ErrorEnvelope,
  404: ErrorEnvelope,
  413: ErrorEnvelope,
  415: ErrorEnvelope,
  422: ErrorEnvelope,
  500: ErrorEnvelope,
} as const;

const MAX_BYTES = 5 * 1024 * 1024;

interface ImageKind {
  mime: string;
  extension: string;
}

/** Detects the format from the first bytes. The declared content type is only a hint. */
function sniffImage(buffer: Buffer): ImageKind | null {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { mime: 'image/png', extension: 'png' };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', extension: 'jpg' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', extension: 'webp' };
  }
  return null;
}

export async function assetRoutes(app: FastifyInstance): Promise<void> {
  const db = () => app.database!.db;
  const uploadRoot = path.resolve(app.config.uploadsDir);

  // Raw binary bodies, up to the same ceiling as the JSON parser. Anything else is rejected by Fastify
  // with 415 before it reaches a handler.
  for (const mime of ['image/png', 'image/jpeg', 'image/webp']) {
    app.addContentTypeParser(
      mime,
      { parseAs: 'buffer', bodyLimit: MAX_BYTES },
      (_request, body, done) => done(null, body),
    );
  }

  app.post(
    '/assets',
    {
      preValidation: [app.authenticate],
      schema: {
        tags: ['Assets'],
        summary: 'Upload an image (raw body, Content-Type: image/png|jpeg|webp)',
        querystring: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: ['product_image', 'logo', 'cover'] },
          },
        },
        response: { 201: AssetSchema, ...errors },
      },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const organizationId = requireOrganization(auth);

      // Two different permissions can legitimately upload: whoever may edit products (their photos)
      // and whoever may edit the restaurant (its logo and cover).
      const permitted =
        auth.permissions.includes('product.update') ||
        auth.permissions.includes('restaurant.update');
      if (!permitted) {
        throw AppError.forbidden('This action requires the "product.update" permission.');
      }

      const body = request.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        throw new AppError('VALIDATION_FAILED', 'Send the image as the raw request body.', {
          details: [{ path: 'body', message: 'No image bytes were received.' }],
        });
      }
      if (body.length > MAX_BYTES) {
        throw new AppError('VALIDATION_FAILED', 'Images must be 5 MB or smaller.', {
          details: [{ path: 'body', message: 'The upload exceeds 5 MB.' }],
        });
      }

      const kind = sniffImage(body);
      if (!kind) {
        throw new AppError('VALIDATION_FAILED', 'Only PNG, JPEG and WebP images are accepted.', {
          details: [{ path: 'body', message: 'The file is not a recognised image.' }],
        });
      }

      const { kind: assetKind = 'product_image' } = request.query as { kind?: string };
      const checksum = createHash('sha256').update(body).digest('hex');
      const storagePath = path.posix.join(organizationId, `${checksum}.${kind.extension}`);

      await mkdir(path.join(uploadRoot, organizationId), { recursive: true });
      await writeFile(path.join(uploadRoot, storagePath), body);

      const [existing] = await db()
        .select()
        .from(assets)
        .where(
          and(
            eq(assets.organizationId, organizationId),
            eq(assets.checksum, checksum),
            eq(assets.kind, assetKind),
          ),
        )
        .limit(1);

      const row =
        existing ??
        (
          await db()
            .insert(assets)
            .values({
              id: randomUUID(),
              organizationId,
              kind: assetKind,
              mimeType: kind.mime,
              byteSize: body.length,
              checksum,
              storagePath,
              uploadedBy: auth.userId,
            })
            .returning()
        )[0]!;

      if (!existing) {
        await recordAudit(db(), {
          organizationId,
          actorId: auth.userId,
          action: 'asset.uploaded',
          targetType: 'asset',
          targetId: row.id,
          after: { mimeType: row.mimeType, byteSize: row.byteSize },
          ...requestOrigin(request),
        });
      }

      return reply.code(201).send({
        id: row.id,
        kind: row.kind,
        mimeType: row.mimeType,
        byteSize: row.byteSize,
        url: `/api/v1/assets/${row.id}`,
        createdAt: row.createdAt.toISOString(),
      });
    },
  );

  /**
   * Serves an image. Public on purpose: the guest menu shows product photos, and a signed URL scheme
   * would add machinery for no benefit — the id is a random UUID, and the content type comes from the
   * database, not from the request.
   */
  app.get(
    '/assets/:assetId',
    {
      schema: {
        tags: ['Assets'],
        summary: 'Fetch an image',
        params: {
          type: 'object',
          properties: { assetId: { type: 'string', format: 'uuid' } },
          required: ['assetId'],
        },
      },
    },
    async (request, reply) => {
      const { assetId } = request.params as { assetId: string };
      const [row] = await db().select().from(assets).where(eq(assets.id, assetId)).limit(1);
      if (!row) throw AppError.notFound('The requested image was not found.');

      try {
        const file = await readFile(path.resolve(uploadRoot, row.storagePath));
        return reply
          .header('content-type', row.mimeType)
          .header('cache-control', 'public, max-age=31536000, immutable')
          .header('x-content-type-options', 'nosniff')
          .header('content-security-policy', "default-src 'none'; sandbox")
          .send(file);
      } catch {
        throw AppError.notFound('The requested image was not found.');
      }
    },
  );
}
