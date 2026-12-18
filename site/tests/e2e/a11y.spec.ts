import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { isPreview, previewDirs } from '../../src/lib/build-env.ts';
import { base } from './base.ts';

// The pages of the build under test: the alpha's output folder for a preview build, else dist/.
const distDir = isPreview() ? previewDirs().outDir : fileURLToPath(new URL('../../dist', import.meta.url));

const langs = [
  { prefix: '', name: 'ru' },
  { prefix: 'en/', name: 'en' },
  { prefix: 'hy/', name: 'hy' },
] as const;

const schemes = ['light', 'dark'] as const;

function builtRoutes(dir: string): string[] {
  const files = fs.readdirSync(dir, { recursive: true }) as string[];
  return files
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => file === 'index.html' || file.endsWith('/index.html'))
    .map((file) => `${base}${file.slice(0, -'index.html'.length)}`)
    .sort();
}

function routesFor(routes: string[], prefix: string): string[] {
  return prefix ? routes.filter((route) => route.startsWith(`${base}${prefix}`)) : routes.filter((route) => !route.startsWith(`${base}en/`) && !route.startsWith(`${base}hy/`));
}

function scrollThrough(page: Page) {
  return page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    scrollTo(0, 0);
  });
}

function formatViolations(violations: { id: string; impact?: string | null; help: string; nodes: { target: unknown[] }[] }[]): string {
  return violations.map((violation) => [
    `${violation.id} (${violation.impact ?? 'n/a'}, ${violation.nodes.length} nodes): ${violation.help}`,
    ...violation.nodes.map((node) => `  ${node.target.join(' ')}`),
  ].join('\n')).join('\n');
}

const routes = builtRoutes(distDir);

for (const { prefix, name } of langs) {
  for (const scheme of schemes) {
    test(`axe: ${name} routes, ${scheme}`, async ({ page }) => {
      test.setTimeout(300_000);
      await page.emulateMedia({ colorScheme: scheme });
      const langRoutes = routesFor(routes, prefix);
      expect(langRoutes.length, `${name} routes`).toBeGreaterThan(3);
      for (const path of langRoutes) {
        await test.step(path, async () => {
          const response = await page.goto(path, { waitUntil: 'networkidle' });
          expect(response?.status(), path).toBe(200);
          await page.evaluate(() => document.fonts.ready);
          await scrollThrough(page);
          await page.waitForTimeout(300);
          const results = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
            .analyze();
          const size = page.viewportSize();
          expect(results.violations, `${path} (${size?.width}px, ${scheme})\n${formatViolations(results.violations)}`).toEqual([]);
        });
      }
    });
  }
}
