import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { satteri } from '@astrojs/markdown-satteri';
import { contentDir, isPreview, previewDirs, siteDir } from './src/lib/build-env.ts';
import { voices } from './src/lib/voices.ts';

const preview = isPreview();
const dirs = preview ? previewDirs() : undefined;

export default defineConfig({
  site: 'https://murlexander.github.io',
  base: '/memo-armenia-summerschool-website/',
  trailingSlash: 'always',
  output: 'static',
  build: { format: 'directory' },
  ...(dirs ? { outDir: dirs.outDir, cacheDir: dirs.cacheDir } : {}),
  // The longread's quotations become blocks of their own (src/lib/voices.ts). MDX takes the same processor.
  markdown: { processor: satteri({ hastPlugins: [voices] }) },
  integrations: [mdx()],
  devToolbar: { enabled: false },
  vite: {
    server: {
      // Content may live outside the project (SITE_CONTENT_DIR).
      fs: { allow: [siteDir, contentDir()] },
    },
  },
});
