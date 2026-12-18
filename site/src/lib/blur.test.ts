import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { blurDataUri } from './blur.ts';

const photo = fileURLToPath(new URL('../content/projects/p901/media/01.jpg', import.meta.url));

test('the blurred preview is a 20px wide inline WebP under 1 KB', async () => {
  const uri = await blurDataUri(photo);
  assert.match(uri ?? '', /^data:image\/webp;base64,/);
  assert.ok((uri ?? '').length < 1024, `preview is ${uri?.length} bytes`);
  const meta = await sharp(Buffer.from(uri!.split(',')[1], 'base64')).metadata();
  assert.equal(meta.width, 20);
});

test('a photo without a file path has no preview', async () => {
  assert.equal(await blurDataUri(undefined), undefined);
});
