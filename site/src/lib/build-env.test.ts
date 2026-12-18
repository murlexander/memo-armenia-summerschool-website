import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { previewDirs, repoDir, siteBase, siteUrl } from './build-env.ts';

test('the site address and base path come from the environment, with today\'s defaults', () => {
  assert.equal(siteUrl({}), 'https://murlexander.github.io');
  assert.equal(siteBase({}), '/memo-armenia-summerschool-website/');
  assert.equal(siteUrl({ SITE_URL: 'https://example.org' }), 'https://example.org');
  assert.equal(siteBase({ SITE_BASE: '/' }), '/');
  assert.equal(siteBase({ SITE_BASE: '/sub' }), '/sub/');
  assert.equal(siteBase({ SITE_BASE: 'sub/' }), '/sub/');
});

test('preview output must not overlap the repository or the content directory', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'site-preview-'));
  const content = path.join(tmp, 'content');
  fs.mkdirSync(content);
  const out = (dir: string) => () => previewDirs({ SITE_OUT_DIR: dir, SITE_CONTENT_DIR: content });
  try {
    for (const dir of [path.join(repoDir, 'dist'), path.join(repoDir, '..alpha-out'), path.dirname(repoDir), content, tmp]) {
      assert.throws(out(dir), /must not overlap/, dir);
    }
    assert.deepEqual(out(path.join(tmp, 'out'))(), { outDir: path.join(tmp, 'out'), cacheDir: path.join(tmp, 'out.cache') });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
