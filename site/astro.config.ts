import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { satteri } from '@astrojs/markdown-satteri';
import { contentDir, isPreview, previewDirs, siteBase, siteDir, siteUrl } from './src/lib/build-env.ts';
import { proseLang } from './src/lib/prose-lang.ts';
import { unusedImages } from './src/lib/unused-images.ts';
import { voices } from './src/lib/voices.ts';

const preview = isPreview();
const dirs = preview ? previewDirs() : undefined;

export default defineConfig({
  site: siteUrl(),
  base: siteBase(),
  trailingSlash: 'always',
  output: 'static',
  build: { format: 'directory' },
  ...(dirs ? { outDir: dirs.outDir, cacheDir: dirs.cacheDir } : {}),
  // The longread's quotations become blocks of their own (src/lib/voices.ts), and its prose marks each run in
  // another language than the page's (src/lib/prose-lang.ts). MDX takes the same processor.
  markdown: { processor: satteri({ hastPlugins: [voices, proseLang] }) },
  integrations: [mdx(), unusedImages()],
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  devToolbar: { enabled: false },
  vite: {
    server: {
      // Content may live outside the project (SITE_CONTENT_DIR).
      fs: { allow: [siteDir, contentDir()] },
    },
  },
});
