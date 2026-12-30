import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

/**
 * RECONCILIATION.md H3: PWA icons derive from the real brand mark (`design/brand/mark.svg`,
 * the orange `#ff7417` rounded square with the white "H" bars), not a generated glyph. The
 * maskable variant drops the mark's own rounded corners (the OS applies its own mask shape) and
 * scales the glyph into an 80% safe zone on a full-bleed background, per the W3C maskable-icon
 * guidance referenced by 10-design-system.md §8.
 */
const MARK_VIEWBOX = 330;
const GLYPH_RECTS = [
  { x: 66, y: 50, width: 44, height: 230, rx: 4 },
  { x: 220, y: 50, width: 44, height: 230, rx: 4 },
  { x: 110, y: 141, width: 110, height: 48, rx: 0 },
];

function maskableSvg(size: number, safeRatio: number): string {
  const scale = (size * safeRatio) / MARK_VIEWBOX;
  const offset = (size - MARK_VIEWBOX * scale) / 2;
  const glyph = GLYPH_RECTS.map(
    (r) =>
      `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="${r.rx}" fill="#ffffff"/>`,
  ).join('\n    ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="#ff7417"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    ${glyph}
  </g>
</svg>`;
}

async function main(): Promise<void> {
  const dir = resolve(process.cwd(), 'public/icons');
  await mkdir(dir, { recursive: true });

  const markSvg = await readFile(resolve(process.cwd(), 'design/brand/mark.svg'));

  const anyIcons: { file: string; size: number }[] = [
    { file: 'icon-192.png', size: 192 },
    { file: 'icon-512.png', size: 512 },
  ];
  for (const t of anyIcons) {
    const png = await sharp(markSvg).resize(t.size, t.size).png().toBuffer();
    await writeFile(resolve(dir, t.file), png);
    console.log(`wrote public/icons/${t.file} (${png.byteLength} bytes)`);
  }

  const maskablePng = await sharp(Buffer.from(maskableSvg(512, 0.8)))
    .png()
    .toBuffer();
  await writeFile(resolve(dir, 'icon-maskable-512.png'), maskablePng);
  console.log(`wrote public/icons/icon-maskable-512.png (${maskablePng.byteLength} bytes)`);
}

void main();
