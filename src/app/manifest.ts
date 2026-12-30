import type { MetadataRoute } from 'next';

/** 10-design-system.md §8. Served at /manifest.webmanifest by the Next 15 metadata convention. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Hurbad Hardware',
    short_name: 'Hurbad',
    description: 'Premium electronics for Somalia, Kenya, Ethiopia, Djibouti and Uganda.',
    lang: 'en',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    theme_color: '#ff7417',
    background_color: '#fbfaf6',
    categories: ['shopping', 'business'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
