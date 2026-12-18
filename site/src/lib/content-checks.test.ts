import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import sharp, { type Sharp } from 'sharp';
import { checkContentDir } from './content-checks.ts';
import { siteDir } from './build-env.ts';

const fixture = path.join(siteDir, 'src', 'content');

function copyFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-content-'));
  fs.cpSync(fixture, dir, { recursive: true });
  return dir;
}

function edit(dir: string, relative: string, change: (text: string) => string) {
  const file = path.join(dir, relative);
  fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8')));
}

async function check(mutate: (dir: string) => void, preview = false) {
  const dir = copyFixture();
  try {
    mutate(dir);
    return await checkContentDir(dir, { preview });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const hasError = (errors: string[], pattern: RegExp) => assert.ok(errors.some((error) => pattern.test(error)), `expected ${pattern} in:\n${errors.join('\n')}`);

test('the fixture passes in public and preview mode', async () => {
  for (const preview of [false, true]) {
    const result = await checkContentDir(fixture, { preview });
    assert.deepEqual(result.errors, []);
  }
});

test('an object must belong to exactly one existing project', async () => {
  const result = await check((dir) => edit(dir, 'objects/o9003/index.yaml', (text) => text.replace('projectId: p902', 'projectId: p999')));
  hasError(result.errors, /needs exactly one project, found 0/);
});

test('duplicate ids and slugs fail', async () => {
  const result = await check((dir) => {
    edit(dir, 'projects/p902/ru.md', (text) => text.replace('slug: primer-proekta-2', 'slug: primer-proekta-1'));
    fs.cpSync(path.join(dir, 'objects/o9005'), path.join(dir, 'objects/o9006'), { recursive: true });
  });
  hasError(result.errors, /duplicate project slug primer-proekta-1/);
  hasError(result.errors, /duplicate object id o9005/);
  hasError(result.errors, /folder name must equal id o9005/);
});

test('a published project needs objects, all of them published', async () => {
  const noObjects = await check((dir) => fs.rmSync(path.join(dir, 'objects/o9003'), { recursive: true }));
  hasError(noObjects.errors, /p902\/ru\.md: project has no objects/);
  const unpublished = await check((dir) => edit(dir, 'objects/o9004/index.yaml', (text) => text.replace('published: true', 'published: false')));
  hasError(unpublished.errors, /published project references unpublished object o9004/);
});

test('a published project needs its required fields and image alt text', async () => {
  const result = await check((dir) => edit(dir, 'projects/p901/ru.md', (text) => text
    .replace(/history: \|[\s\S]*?fromAuthor:/, 'history: ""\nfromAuthor:')
    .replace('alt: "Абстрактная композиция-заглушка: терракотовый фон и зелёный круг"', 'alt: ""')));
  hasError(result.errors, /published project p901 needs history/);
  hasError(result.errors, /media\.1\.alt/);
});

test('gaps in unpublished content only warn, in public and preview mode alike', async () => {
  const unpublish = (dir: string) => {
    edit(dir, 'projects/p903/ru.md', (text) => text.replace('published: true', 'published: false').replace(/team: \[.*\]/, 'team: []'));
    for (const id of ['o9004', 'o9005']) edit(dir, `objects/${id}/index.yaml`, (text) => text.replace('published: true', 'published: false'));
    fs.rmSync(path.join(dir, 'objects/o9004'), { recursive: true });
    fs.rmSync(path.join(dir, 'objects/o9005'), { recursive: true });
  };
  const publicResult = await check(unpublish);
  assert.deepEqual(publicResult.errors, []);
  assert.ok(publicResult.warnings.some((warning) => /p903\/ru\.md: project has no objects/.test(warning)));
  const previewResult = await check(unpublish, true);
  assert.deepEqual(previewResult.errors, []);
  assert.ok(previewResult.warnings.some((warning) => /p903\/ru\.md: missing team/.test(warning)));
  assert.ok(previewResult.warnings.some((warning) => /p903\/ru\.md: project has no objects/.test(warning)));
});

test('unpublished objects may lack a project or be claimed twice; published ones may not', async () => {
  const orphan = await check((dir) => edit(dir, 'objects/o9004/index.yaml', (text) => text.replace('published: true', 'published: false').replace(/projectId: p\d+\n/, '')), true);
  assert.ok(orphan.warnings.some((warning) => /o9004\/index\.yaml: object has no project/.test(warning)));
  const published = await check((dir) => edit(dir, 'objects/o9001/index.yaml', (text) => `${text}alsoClaimedBy: [p902]\n`));
  hasError(published.errors, /o9001\/index\.yaml: published: a published object needs a project/);
  const unknown = await check((dir) => edit(dir, 'objects/o9001/index.yaml', (text) => `${text.replace('published: true', 'published: false')}alsoClaimedBy: [p999]\n`));
  hasError(unknown.errors, /alsoClaimedBy names unknown or own project p999/);
});

test('cut-out metadata must match the image', async () => {
  const result = await check((dir) => edit(dir, 'objects/o9001/index.yaml', (text) => text.replace('width: 900', 'width: 901')));
  hasError(result.errors, /do not match the image/);
});

test('missing media files and longread alt text fail', async () => {
  const result = await check((dir) => {
    fs.rmSync(path.join(dir, 'projects/p902/media/yt-poster.jpg'));
    edit(dir, 'pages/pokr-ayrum/ru.mdx', (text) => text.replace(/ alt="[^"]*"/, ''));
  });
  hasError(result.errors, /YouTube poster not found/);
  hasError(result.errors, /Figure without alt text/);
});

test('a longread Figure needs alt text that is not blank, however the attribute is spaced', async () => {
  const withAlt = (alt: string) => check((dir) => edit(dir, 'pages/pokr-ayrum/ru.mdx', (text) => text.replace(/ alt="[^"]*"/, ` ${alt}`)));
  for (const alt of ['alt="   "', "alt={''}", 'alt={""}', 'alt={ " " }', 'alt={}']) hasError((await withAlt(alt)).errors, /Figure without alt text/);
  for (const alt of ['alt = "Two blue houses"', "alt='Two blue houses'", "alt={'Two blue houses'}", 'alt={figureAlt}']) {
    assert.deepEqual((await withAlt(alt)).errors, [], alt);
  }
});

test('a medium must come from the vocabulary, and a shift must be 1 or 2', async () => {
  const result = await check((dir) => edit(dir, 'projects/p901/ru.md', (text) => text
    .replace('medium: ["mosaic"]', 'medium: ["mosaic", "pottery"]\nshift: 3')));
  hasError(result.errors, /p901\/ru\.md: medium\.1: /);
  hasError(result.errors, /shift: /);
  const unpublished = await check((dir) => edit(dir, 'projects/p901/ru.md', (text) => text
    .replace('published: true', 'published: false').replace('medium: ["mosaic"]', 'medium: ["mosaic", "mosaic"]')));
  hasError(unpublished.errors, /lists a medium twice/);
});

test('a map place naming an unknown project warns without failing', async () => {
  for (const preview of [false, true]) {
    const result = await check((dir) => edit(dir, 'map.yaml', (text) => text.replace('projectIds: [p901]', 'projectIds: [p901, p999]')), preview);
    assert.deepEqual(result.errors, []);
    assert.ok(result.warnings.includes('map.yaml: place pl902 names unknown project p999'), result.warnings.join('\n'));
  }
});

// A small generated photo in place of a fixture image; `write` adds what is being tested.
async function replaceImage(dir: string, relative: string, write: (image: Sharp) => Sharp, size = { width: 40, height: 30 }) {
  const image = sharp({ create: { ...size, channels: 3, background: '#a0522d' } });
  fs.writeFileSync(path.join(dir, relative), await write(image).jpeg().toBuffer());
}

async function checkImage(write: (image: Sharp) => Sharp, size?: { width: number; height: number }, preview = false) {
  const dir = copyFixture();
  try {
    await replaceImage(dir, 'projects/p902/media/yt-poster.jpg', write, size);
    return await checkContentDir(dir, { preview });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('an image carrying EXIF, XMP or IPTC fails, published or not', async () => {
  const exif = (image: Sharp) => image.withExif({ IFD0: { Artist: 'Example' } });
  hasError((await checkImage(exif)).errors, /p902\/media\/yt-poster\.jpg: carries EXIF metadata/);
  hasError((await checkImage(exif, undefined, true)).errors, /yt-poster\.jpg: carries EXIF metadata/);
  hasError((await checkImage((image) => image.withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"></x:xmpmeta>'))).errors, /yt-poster\.jpg: carries XMP metadata/);
  // An unpublished project's image too: its master is the same file once it is published.
  const dir = copyFixture();
  try {
    edit(dir, 'projects/p903/ru.md', (text) => text.replace('published: true', 'published: false'));
    for (const id of ['o9004', 'o9005']) edit(dir, `objects/${id}/index.yaml`, (text) => text.replace('published: true', 'published: false'));
    await replaceImage(dir, 'projects/p903/media/01.jpg', (image) => image.withMetadata());
    hasError((await checkContentDir(dir, { preview: false })).errors, /p903\/media\/01\.jpg: carries EXIF metadata/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PNG text blocks count as metadata', async () => {
  // A tEXt chunk spliced in after IHDR, as image editors write them.
  const dir = copyFixture();
  try {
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
    hasError((await checkContentDir(dir, { preview: false })).errors, /o9001\/image\.png: carries PNG text metadata/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an sRGB colour profile may stay; another profile fails', async () => {
  assert.deepEqual((await checkImage((image) => image.withIccProfile('srgb'))).errors, []);
  hasError((await checkImage((image) => image.withIccProfile('p3'))).errors, /yt-poster\.jpg: has a colour profile other than sRGB \(sP3C\)/);
});

test('an image over 2400 px on its long edge fails', async () => {
  assert.deepEqual((await checkImage((image) => image, { width: 2400, height: 1600 })).errors, []);
  hasError((await checkImage((image) => image, { width: 1600, height: 2401 })).errors, /yt-poster\.jpg: is 1600×2401, over 2400 px on the long edge/);
});

test('a studio name may hold no comma, and two studios may not share a name in any language', async () => {
  hasError((await check((dir) => edit(dir, 'projects/p901/ru.md', (text) => text.replace('studio: "Пример студии"', 'studio: "Кино, фото"')))).errors, /ru: studio name «Кино, фото» has a comma/);
  const shared = await check((dir) => {
    edit(dir, 'projects/p902/ru.md', (text) => text.replace(/^---\n/, '---\nstudio: "Другая студия"\n'));
    for (const id of ['p901', 'p902']) fs.writeFileSync(path.join(dir, 'projects', id, 'en.md'), '---\nstudio: "Studio"\n---\n');
  });
  hasError(shared.errors, /en: studios Пример студии, Другая студия share the name «Studio»/);
});
