// The publication gate as a whole (content.config.ts, content.ts and shownPlaces in map.ts): a real public build of the
// fixture with one project unpublished must hold nothing of it. The real content names school-age people before they
// approve it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { siteDir } from './build-env.ts';

test('a public build holds no page, text, place name or image of an unpublished project', () => {
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'site-public-'));
  const content = path.join(tmp, 'content');
  const out = path.join(tmp, 'out');
  const edit = (relative: string, change: (text: string) => string) => {
    const file = path.join(content, relative);
    fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8')));
  };
  try {
    fs.cpSync(path.join(siteDir, 'src', 'content'), content, { recursive: true });
    // Everything p903 owns carries the word "secret", its photo's file name included.
    fs.renameSync(path.join(content, 'projects/p903/media/01.jpg'), path.join(content, 'projects/p903/media/secret.jpg'));
    edit('projects/p903/ru.md', (text) => text
      .replace('published: true', 'published: false').replace('slug: primer-proekta-3', 'slug: secret-project')
      .replace('Пример проекта 3', 'secret title').replace('Участница Г.', 'secret name').replace('./media/01.jpg', './media/secret.jpg'));
    for (const id of ['o9004', 'o9005']) {
      fs.renameSync(path.join(content, `objects/${id}/image.png`), path.join(content, `objects/${id}/secret.png`));
      edit(`objects/${id}/index.yaml`, (text) => `${text.replace('published: true', 'published: false').replace(/label: ".*"/, 'label: "secret object"')}image: ./secret.png\n`);
    }
    edit('map.yaml', (text) => text.replace('Пример места проекта 3', 'secret place'));

    // The site's own config with this test's output and cache, so the site's data store never sees the copy.
    const config = path.join(tmp, 'astro.config.mjs');
    fs.writeFileSync(config, `import config from ${JSON.stringify(pathToFileURL(path.join(siteDir, 'astro.config.ts')).href)};
export default { ...config, outDir: ${JSON.stringify(out)}, cacheDir: ${JSON.stringify(path.join(tmp, 'cache'))} };`);
    const env = { ...process.env, SITE_CONTENT_DIR: content, SITE_PREVIEW: '' };
    const build = spawnSync(process.execPath, [path.join(siteDir, 'node_modules/astro/bin/astro.mjs'), 'build', '--config', path.relative(siteDir, config)], { cwd: siteDir, env, encoding: 'utf8' });
    assert.equal(build.status, 0, build.stdout + build.stderr);

    const files = fs.readdirSync(out, { recursive: true, encoding: 'utf8' });
    assert.ok(files.includes(path.join('found', 'primer-proekta-1', 'index.html')), 'the published projects are there');
    const leaks = files.filter((file) => /secret/i.test(file) || (/\.(?:html|js|css|json|xml|txt)$/.test(file) && /secret|p903/i.test(fs.readFileSync(path.join(out, file), 'utf8'))));
    assert.deepEqual(leaks, []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
