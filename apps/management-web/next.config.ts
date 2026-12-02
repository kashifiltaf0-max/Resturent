import type { NextConfig } from 'next';

/**
 * The browser always talks to this app's own origin. `/api`, `/health` and `/docs` are proxied to
 * the API server, so no browser-side code needs to know where the API lives and no CORS
 * configuration leaks into the client.
 */
const apiInternalUrl = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Workspace packages ship TypeScript sources; Next compiles them as part of the app.
  transpilePackages: [
    '@restaurant-os/ui',
    '@restaurant-os/design-tokens',
    '@restaurant-os/contracts',
  ],
  // Hosted previews serve the dev server from a different origin than it binds to.
  allowedDevOrigins: ['*.e2b.app', 'localhost'],
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${apiInternalUrl}/api/:path*` },
      { source: '/health/:path*', destination: `${apiInternalUrl}/health/:path*` },
      { source: '/docs', destination: `${apiInternalUrl}/docs` },
      { source: '/docs/:path*', destination: `${apiInternalUrl}/docs/:path*` },
    ];
  },
};

export default nextConfig;
