// Astro writes the full-size original of every image in the content collections to the output and takes it away again
// once it has made that image's page sizes. An image no page shows gets no sizes, so its original stayed: the cut-out of
// each object without a project, linked from nowhere but public. Whatever no page, stylesheet or script names goes.
import type { AstroIntegration } from 'astro';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const names = /\.(?:avif|gif|jpe?g|png|webp)$/i;
const readers = /\.(?:css|html|js)$/i;

/** Deletes the images in `outDir/assetsDir` whose file name appears in no page, stylesheet or script; returns their names. */
export function removeUnusedImages(outDir: string, assetsDir = '_astro'): string[] {
  const assets = path.join(outDir, assetsDir);
  if (!fs.existsSync(assets)) return [];
  const unused = new Set(fs.readdirSync(assets).filter((name) => names.test(name)));
  for (const file of fs.readdirSync(outDir, { recursive: true, encoding: 'utf8' })) {
    if (!readers.test(file)) continue;
    const text = fs.readFileSync(path.join(outDir, file), 'utf8');
    for (const name of unused) if (text.includes(name) || text.includes(encodeURI(name))) unused.delete(name);
  }
  for (const name of unused) fs.rmSync(path.join(assets, name));
  return [...unused];
}

export const unusedImages = (): AstroIntegration => ({
  name: 'unused-images',
  hooks: {
    'astro:build:done': ({ dir, logger }) => {
      const removed = removeUnusedImages(fileURLToPath(dir));
      if (removed.length) logger.info(`removed ${removed.length} images that no page shows`);
    },
  },
});
