import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { removeUnusedImages } from './unused-images.ts';

test('an image that no page, stylesheet or script names leaves the output; the rest stays', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'site-images-'));
  try {
    fs.mkdirSync(path.join(out, '_astro'));
    fs.mkdirSync(path.join(out, 'found', 'one'), { recursive: true });
    fs.writeFileSync(path.join(out, 'index.html'), '<img src="/base/_astro/a.H1.webp" srcset="/base/_astro/a.H1_400.webp 400w, /base/_astro/%D1%84.H6.webp 800w">');
    fs.writeFileSync(path.join(out, 'found', 'one', 'index.html'), '<meta property="og:image" content="https://example.org/base/_astro/card.H2.png">');
    fs.writeFileSync(path.join(out, '_astro', 'site.css'), 'p{background:url(/base/_astro/paper.H3.png)}');
    fs.writeFileSync(path.join(out, 'favicon.png'), '');
    for (const name of ['a.H1.webp', 'a.H1_400.webp', 'card.H2.png', 'paper.H3.png', 'image.H4.png', 'font.H5.woff2', 'ф.H6.webp']) fs.writeFileSync(path.join(out, '_astro', name), '');
    assert.deepEqual(removeUnusedImages(out), ['image.H4.png']);
    assert.deepEqual(fs.readdirSync(path.join(out, '_astro')).sort(), ['a.H1.webp', 'a.H1_400.webp', 'card.H2.png', 'font.H5.woff2', 'paper.H3.png', 'site.css', 'ф.H6.webp']);
    assert.ok(fs.existsSync(path.join(out, 'favicon.png')));
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('an output without assets is left alone', () => {
  assert.deepEqual(removeUnusedImages(path.join(os.tmpdir(), 'no-such-output')), []);
});
