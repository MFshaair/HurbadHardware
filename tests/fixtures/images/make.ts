// Generates the checked-in fixture image. Run once: pnpm exec tsx tests/fixtures/images/make.ts
import sharp from 'sharp';

void sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 11, g: 61, b: 145 } } })
  .png()
  .toFile('tests/fixtures/images/sample-800x600.png');
