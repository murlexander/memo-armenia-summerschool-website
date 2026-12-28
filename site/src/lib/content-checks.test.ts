// check-content is the gate before publication. These tests prove it still refuses what must never go public.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import sharp, { type Sharp } from 'sharp';
import { checkContentDir } from './content-checks.ts';
import { siteDir } from './build-env.ts';

/** The errors check-content reports for a changed copy of the fixture. */
async function errorsAfter(change: (dir: string) => void | Promise<void>, preview = false): Promise<string[]> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-content-'));
  try {
    fs.cpSync(path.join(siteDir, 'src', 'content'), dir, { recursive: true });
    await change(dir);
    return (await checkContentDir(dir, { preview })).errors;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function edit(dir: string, relative: string, change: (text: string) => string) {
  const file = path.join(dir, relative);
  fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8')));
}

const hasError = (errors: string[], pattern: RegExp) => assert.ok(errors.some((error) => pattern.test(error)), `expected ${pattern} in:\n${errors.join('\n')}`);

test('published content may not reach unpublished or disputed content', async () => {
  const unpublished = await errorsAfter((dir) => edit(dir, 'objects/o9004/index.yaml', (text) => text.replace('published: true', 'published: false')));
  hasError(unpublished, /published project references unpublished object o9004/);
  const disputed = await errorsAfter((dir) => edit(dir, 'objects/o9001/index.yaml', (text) => `${text}alsoClaimedBy: [p902]\n`));
  hasError(disputed, /o9001\/index\.yaml: published: a published object needs a project/);
});

test('an image carrying metadata fails, published or not', async () => {
  const replaceImage = (write: (image: Sharp) => Sharp) => async (dir: string) => {
    const image = sharp({ create: { width: 40, height: 30, channels: 3, background: '#a0522d' } });
    fs.writeFileSync(path.join(dir, 'projects/p903/media/01.jpg'), await write(image).jpeg().toBuffer());
  };
  const withExif = replaceImage((image) => image.withExif({ IFD0: { Artist: 'Example' } }));
  hasError(await errorsAfter(withExif), /p903\/media\/01\.jpg: carries EXIF metadata/);
  hasError(await errorsAfter(withExif, true), /p903\/media\/01\.jpg: carries EXIF metadata/);
  hasError(await errorsAfter(replaceImage((image) => image.withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"></x:xmpmeta>'))), /p903\/media\/01\.jpg: carries XMP metadata/);
  // An unpublished project's image too: its master is the same file once it is published.
  hasError(await errorsAfter(async (dir) => {
    edit(dir, 'projects/p903/ru.md', (text) => text.replace('published: true', 'published: false'));
    for (const id of ['o9004', 'o9005']) edit(dir, `objects/${id}/index.yaml`, (text) => text.replace('published: true', 'published: false'));
    await withExif(dir);
  }), /p903\/media\/01\.jpg: carries EXIF metadata/);
  // A tEXt chunk spliced into a PNG after IHDR, as image editors write them.
  hasError(await errorsAfter((dir) => {
    const file = path.join(dir, 'objects/o9001/image.png');
    const png = fs.readFileSync(file);
    const data = Buffer.from('Comment\0Taken at home', 'latin1');
    const chunk = Buffer.alloc(12 + data.length);
    chunk.writeUInt32BE(data.length, 0);
    chunk.write('tEXt', 4, 'latin1');
    data.copy(chunk, 8);
    chunk.writeUInt32BE(zlib.crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
    const afterHeader = 8 + 12 + png.readUInt32BE(8);
    fs.writeFileSync(file, Buffer.concat([png.subarray(0, afterHeader), chunk, png.subarray(afterHeader)]));
  }), /o9001\/image\.png: carries PNG text metadata/);
});
