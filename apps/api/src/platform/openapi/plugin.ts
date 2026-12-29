import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { API_VERSION } from '@restaurant-os/contracts';
import type { FastifyInstance } from 'fastify';

import type { AppConfig } from '../config/env';

/**
 * OpenAPI is generated from the route schemas themselves — there is no hand-maintained spec file
 * to drift. `pnpm api:openapi` writes the artefact to docs/api/openapi.json for review and for
 * client generation.
 */
export async function registerOpenApi(app: FastifyInstance, config: AppConfig): Promise<void> {
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'ServeMind API',
        version: config.version,
        description: [
          'Restaurant OS HTTP API.',
          '',
          `Business endpoints live under \`/api/${API_VERSION}\`. Operational endpoints (\`/health\`) are`,
          'unversioned because orchestrators and monitors depend on them across releases.',
          '',
          'Every error response uses the `ErrorEnvelope` shape; switch on `error.code`, never on text.',
        ].join('\n'),
      },
      servers: [{ url: 'http://localhost:4000', description: 'Local development' }],
      tags: [
        { name: 'Platform', description: 'Service metadata.' },
        {
          name: 'Operations',
          description: 'Liveness and readiness for orchestrators and monitors.',
        },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
            description:
              'Staff and owner sessions. Guest QR sessions use a scoped table token instead.',
          },
        },
      },
    },
  });

  if (config.docsEnabled) {
    await app.register(swaggerUi, {
      routePrefix: '/docs',
      staticCSP: true,
      uiConfig: { docExpansion: 'list', deepLinking: true, displayRequestDuration: true },
    });
  }
}
