// A tiny blurred copy of a photo, inlined as a data URI: a little colour while the real file loads.
import sharp from 'sharp';

const WIDTH = 20;
const cache = new Map<string, Promise<string | undefined>>();

export async function blurDataUri(fsPath: string | undefined): Promise<string | undefined> {
  if (!fsPath) return undefined;
  const cached = cache.get(fsPath);
  if (cached) return cached;
  const pending = sharp(fsPath)
    .rotate()
    .resize({ width: WIDTH, withoutEnlargement: true })
    .blur(1.2)
    .webp({ quality: 35 })
    .toBuffer()
    .then((buffer) => `data:image/webp;base64,${buffer.toString('base64')}`);
  cache.set(fsPath, pending);
  return pending;
}
