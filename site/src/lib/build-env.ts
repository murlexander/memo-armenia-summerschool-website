// Build environment: where content comes from and whether this is a team preview.
// Used by astro.config.ts, content.config.ts and scripts/check-content.ts (Node only).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type Env = Record<string, string | undefined>;

export const siteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const repoDir = path.dirname(siteDir);

export function isPreview(env: Env = process.env): boolean {
  return env.SITE_PREVIEW === '1';
}

const defaultSiteUrl = 'https://murlexander.github.io';
const defaultSiteBase = '/memo-armenia-summerschool-website/';

/** Public origin for canonical and share links: SITE_URL or the GitHub Pages address. */
export function siteUrl(env: Env = process.env): string {
  return env.SITE_URL || defaultSiteUrl;
}

/** Base path every page and asset lives under: SITE_BASE or the GitHub Pages subpath. */
export function siteBase(env: Env = process.env): string {
  const value = env.SITE_BASE || defaultSiteBase;
  const path = value.startsWith('/') ? value : `/${value}`;
  return path.endsWith('/') ? path : `${path}/`;
}

/** Absolute content directory: SITE_CONTENT_DIR or the public fixture in site/src/content. */
export function contentDir(env: Env = process.env): string {
  const value = env.SITE_CONTENT_DIR;
  if (!value) return path.join(siteDir, 'src', 'content');
  if (!path.isAbsolute(value)) throw new Error(`SITE_CONTENT_DIR must be an absolute path, got "${value}"`);
  if (!fs.existsSync(value)) throw new Error(`SITE_CONTENT_DIR does not exist: ${value}`);
  return path.resolve(value);
}

/** Resolve symlinks and letter case for the longest existing prefix, so /tmp and /private/tmp (or .T3 and .t3) compare equal. */
function realPathLoose(target: string): string {
  let existing = path.resolve(target);
  const rest: string[] = [];
  while (!fs.existsSync(existing)) {
    rest.unshift(path.basename(existing));
    const parent = path.dirname(existing);
    if (parent === existing) break;
    existing = parent;
  }
  return path.join(fs.realpathSync.native(existing), ...rest);
}

export function isInside(child: string, parent: string): boolean {
  const relative = path.relative(realPathLoose(parent), realPathLoose(child));
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/**
 * Output and cache directories for a preview build. Preview output may contain unpublished
 * material, so it must never be written inside this public repository. Astro empties the output
 * directory first, so it must not contain the repository or overlap the content directory either.
 */
export function previewDirs(env: Env = process.env): { outDir: string; cacheDir: string } {
  const value = env.SITE_OUT_DIR;
  if (!value || !path.isAbsolute(value)) {
    throw new Error('SITE_PREVIEW=1 requires SITE_OUT_DIR: an absolute path outside the public repository.');
  }
  const outDir = path.resolve(value);
  const content = contentDir(env);
  if ([repoDir, content].some((dir) => isInside(outDir, dir) || isInside(dir, outDir))) {
    throw new Error(`SITE_OUT_DIR must not overlap the public repository (${repoDir}) or the content directory (${content}), got ${outDir}`);
  }
  return { outDir, cacheDir: `${outDir}.cache` };
}
