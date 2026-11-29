// Generates the PWA icons in public/ from public/favicon.svg. Idempotent: output is overwritten.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { stdout } from 'node:process';
import sharp from 'sharp';

const publicDir = new URL('../public/', import.meta.url);
const svg = await readFile(fileURLToPath(new URL('favicon.svg', publicDir)));
const BACKGROUND = '#efe4d0';

// Renders the SVG at `size` px (high density so the vector stays crisp).
const render = (size) =>
  sharp(svg, { density: (72 * size) / 32 * 2 })
    .resize(size, size)
    .png()
    .toBuffer();

// Regular icons: the favicon as-is.
for (const size of [192, 512]) {
  await sharp(await render(size)).toFile(fileURLToPath(new URL(`icon-${size}.png`, publicDir)));
}

// Maskable icon: artwork scaled into the central 80% (safe zone) on a solid background.
const inner = Math.round(512 * 0.8);
const offset = (512 - inner) / 2;
await sharp({
  create: { width: 512, height: 512, channels: 4, background: BACKGROUND },
})
  .composite([{ input: await render(inner), left: offset, top: offset }])
  .png()
  .toFile(fileURLToPath(new URL('icon-maskable-512.png', publicDir)));

stdout.write('icons written\n');
