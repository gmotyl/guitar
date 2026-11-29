// Reads the static output in dist/: run `corepack pnpm build` before this file,
// otherwise every test here fails on the missing files (on purpose: no silent skip).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAGES } from '../pages';

const DIST = join(process.cwd(), 'dist');
const read = (file: string) => readFileSync(join(DIST, file), 'utf8');
const doc = (file: string) => new DOMParser().parseFromString(read(file), 'text/html');
const manifest = () =>
  JSON.parse(read('manifest.webmanifest')) as {
    name: string;
    short_name: string;
    lang: string;
    start_url: string;
    scope: string;
    display: string;
    background_color: string;
    theme_color: string;
    icons: { src: string; sizes: string; type: string; purpose?: string }[];
  };

/** Every HTML file the site ships: both homes, every registry page in both languages, 404. */
const HTML_FILES = [
  ...(['pl', 'en'] as const).flatMap((lang) => [`${lang}/index.html`, ...PAGES.map((p) => `${lang}/${p.slug}/index.html`)]),
  '404.html',
];

/** The unprefixed redirect stubs: `/` and `/<slug>` (no language prefix). */
const STUB_FILES = ['index.html', ...PAGES.map((p) => `${p.slug}/index.html`)];

describe('pwa build output', () => {
  it('manifest has the required fields', () => {
    expect(manifest()).toMatchObject({
      name: 'Gitara',
      short_name: 'Gitara',
      lang: 'pl',
      start_url: '/pl/',
      scope: '/',
      display: 'standalone',
      background_color: '#faf8f4',
      theme_color: '#faf8f4',
    });
  });

  it('manifest icons exist in dist, including a maskable one', () => {
    const { icons } = manifest();
    const has = (sizes: string, purpose: string) =>
      icons.some((i) => i.sizes === sizes && (i.purpose ?? 'any') === purpose);
    expect(has('192x192', 'any')).toBe(true);
    expect(has('512x512', 'any')).toBe(true);
    expect(has('512x512', 'maskable')).toBe(true);
    for (const icon of icons) expect(existsSync(join(DIST, icon.src)), icon.src).toBe(true);
  });

  it('start_url is inside scope', () => {
    const { start_url, scope } = manifest();
    const base = 'https://guitar.motyl.dev';
    const start = new URL(start_url, new URL(scope, base));
    expect(start.pathname.startsWith(new URL(scope, base).pathname)).toBe(true);
  });

  it('every page links the manifest, touch icon and theme colours', () => {
    for (const file of [...HTML_FILES, ...STUB_FILES]) {
      const d = doc(file);
      expect(d.querySelector('link[rel="manifest"]')?.getAttribute('href'), file).toBe('/manifest.webmanifest');
      expect(d.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'), file).toMatch(/^\/icon-(192|512)\.png$/);
      const theme = (scheme: string) =>
        d.querySelector(`meta[name="theme-color"][media="(prefers-color-scheme: ${scheme})"]`)?.getAttribute('content');
      expect(theme('light'), file).toBe('#faf8f4');
      expect(theme('dark'), file).toBe('#161513');
      expect(d.querySelector('script[src="/registerSW.js"]'), file).not.toBeNull();
    }
  });

  it('service worker pre-caches every URL users navigate to, as Workbox looks them up', () => {
    const sw = read('sw.js');
    // Precache keys as Workbox resolves them against the site root.
    const cache = new Set(Array.from(sw.matchAll(/url:\s*"([^"]+)"/g)).map((m) => new URL(m[1], 'https://x/').pathname));
    // Workbox generateURLVariations (directoryIndex "index.html", default cleanURLs): the path itself,
    // path + index.html when it ends with "/", then path + ".html". First hit wins; no interchangeable forms.
    expect(sw).toContain('directoryIndex:"index.html"');
    const hit = (path: string) =>
      [path, ...(path.endsWith('/') ? [`${path}index.html`] : []), `${path}.html`].some((c) => cache.has(c));
    const requests = (['pl', 'en'] as const).flatMap((lang) => [
      `/${lang}/`,
      `/${lang}`,
      ...PAGES.flatMap((p) => [`/${lang}/${p.slug}`, `/${lang}/${p.slug}/`]),
    ]);
    // Unprefixed redirect stubs: `/`, `/<slug>` and `/<slug>/`.
    requests.push('/', ...PAGES.flatMap((p) => [`/${p.slug}`, `/${p.slug}/`]));
    const misses = requests.filter((r) => !hit(r));
    expect(misses).toEqual([]);
    // 404 is relied on only for the slashless request `/404` (what Cloudflare serves for 404.html).
    expect(hit('/404'), '/404').toBe(true);
  });
});
