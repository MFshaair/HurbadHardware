import bundleAnalyzer from '@next/bundle-analyzer';
import { withSentryConfig } from '@sentry/nextjs';
import withSerwistInit from '@serwist/next';
import { withBotId } from 'botid/next/config';
import createNextIntlPlugin from 'next-intl/plugin';
import type { NextConfig } from 'next';
const withNextIntl = createNextIntlPlugin('./src/lib/i18n/request.ts');
const withBundleAnalyzer = bundleAnalyzer({ enabled: process.env.ANALYZE === 'true' });
const withSerwist = withSerwistInit({
  swSrc: 'src/app/sw.ts',
  swDest: 'public/sw.js',
  // The dev server would otherwise serve a stale precache while you edit.
  disable: process.env.NODE_ENV === 'development',
  reloadOnOnline: true,
  // The __fake/** test-only routes (Phase 0/4) are never used by a real visitor, and their
  // dynamic-segment chunk (upload/[...key]) 404s when precached: the manifest URL percent-encodes
  // its brackets (%5B...key%5D), but Next's static file server only matches the literal,
  // unencoded [...key] path on disk — a real mismatch, not a stale build artifact (confirmed by
  // a from-scratch `rm -rf .next && pnpm build`, same 404 every time). Excluding the whole
  // __fake tree sidesteps it and matches the general PWA goal of only precaching real storefront
  // assets anyway. `.js.map` files are never served (sourcemaps aren't published to end users)
  // and would 404 the same way if left in the precache list.
  exclude: [/\/__fake\//, /%5F%5Ffake/, /\.map$/],
});
const mediaHost = process.env.NEXT_PUBLIC_MEDIA_HOST;
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // `pnpm typecheck` and `pnpm lint` already gate CI before merge; re-running both inside
  // `next build` duplicates that work and was pushing the Vercel build container's memory
  // past its limit (OOM after a successful webpack compile, during Next's own type-check pass).
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: mediaHost
      ? [{ protocol: 'https', hostname: mediaHost, pathname: '/storage/v1/object/public/media/**' }]
      : [],
  },
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        { key: 'X-Frame-Options', value: 'DENY' },
      ],
    },
  ],
  // `@sentry/nextjs`'s client always pushes `browserTracingIntegration()` into its default
  // integrations (see its own client/index.js) regardless of `tracesSampleRate`'s value — it is
  // only tree-shaken out when the build defines `__SENTRY_TRACING__` as `false`. Unshaken, that
  // integration and its ~45 concatenated dependency modules alone are ~124 kB gzipped — more
  // than two thirds of the whole 180 kB budget (01-product-spec.md §6) — on every single route,
  // since it's loaded from the root `instrumentation-client.ts`. Error capture (`Sentry.init`,
  // `captureException`, `beforeSend` scrubbing) is unaffected; only the heavier client-side
  // performance-tracing instrumentation is dropped from the bundle.
  webpack: (config, { isServer, webpack }) => {
    if (!isServer) {
      config.plugins.push(new webpack.DefinePlugin({ __SENTRY_TRACING__: JSON.stringify(false) }));
    }
    return config;
  },
};
export default withSerwist(
  withSentryConfig(withBotId(withNextIntl(withBundleAnalyzer(nextConfig))), {
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    silent: true,
    telemetry: false,
    disableLogger: true,
    widenClientFileUpload: true,
  }),
);
