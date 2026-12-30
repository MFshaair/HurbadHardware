import { defaultCache } from '@serwist/next/worker';
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { CacheFirst, ExpirationPlugin, NetworkFirst, Serwist } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const mediaHost = process.env.NEXT_PUBLIC_MEDIA_HOST ?? '';

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      // 10-design-system.md §8: product media, CacheFirst for 30 days (content-addressed keys, ADR-008).
      matcher: ({ url }: { url: URL }) => mediaHost.length > 0 && url.hostname === mediaHost,
      handler: new CacheFirst({
        cacheName: 'hh-media',
        plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 24 * 60 * 60 })],
      }),
    },
    {
      // Storefront pages: fresh when online, cached shell when not.
      matcher: ({ request, url }: { request: Request; url: URL }) =>
        request.mode === 'navigate' &&
        !url.pathname.startsWith('/api/') &&
        !url.pathname.startsWith('/admin'),
      handler: new NetworkFirst({
        cacheName: 'hh-pages',
        networkTimeoutSeconds: 5,
        plugins: [new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 24 * 60 * 60 })],
      }),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [
      {
        url: '/en/offline',
        matcher: ({ request }: { request: Request }) => request.destination === 'document',
      },
    ],
  },
});

serwist.addEventListeners();
