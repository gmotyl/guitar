// @ts-check
import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import AstroPWA from '@vite-pwa/astro';

export default defineConfig({
  output: 'static',
  site: 'https://guitar.motyl.dev',
  trailingSlash: 'ignore',
  integrations: [
    preact(),
    AstroPWA({
      registerType: 'autoUpdate',
      // The manifest link and registerSW.js script live in PwaHead.astro so redirect stubs and the 404 page carry them too.
      injectRegister: 'script',
      manifest: {
        name: 'Gitara',
        short_name: 'Gitara',
        lang: 'pl',
        start_url: '/pl/',
        scope: '/',
        display: 'standalone',
        background_color: '#faf8f4',
        theme_color: '#faf8f4',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,svg,png,webmanifest}'],
        navigateFallback: null,
      },
      // Keeps the `<dir>/index.html` entries and adds the slashless ones, so `/pl/` and `/pl` (and every page) hit the precache.
      experimental: { directoryAndTrailingSlashHandler: true },
      devOptions: { enabled: false },
    }),
  ],
  i18n: {
    locales: ['pl', 'en'],
    defaultLocale: 'pl',
    routing: { prefixDefaultLocale: true, redirectToDefaultLocale: false },
  },
});
