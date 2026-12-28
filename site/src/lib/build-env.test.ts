import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { previewDirs, repoDir } from './build-env.ts';

// The preview holds unapproved material. Inside this public repository it could be committed and pushed, and Astro
// empties the output directory first, so it must not hold the content either.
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
