import { expect, test, type Page } from '@playwright/test';

import { base } from './base.ts';

async function openProject(page: Page) {
  await page.goto(`${base}found/`);
  const path = await page.locator('.catalogue a').first().getAttribute('href');
  await page.goto(path!);
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
}

async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  // Let the scroll event and its rAF callback finish, even when the state stays the same.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

test('the language switch clears reading content and returns on scroll up and at page edges', async ({ page }) => {
  const end = await openProject(page);
  const switcher = page.locator('.lang-switch');
  const middle = Math.floor(end / 2);
  expect(middle).toBeGreaterThan(100);
  await expect(switcher).toHaveCSS('opacity', '1');
  await scrollTo(page, middle);
  await expect(switcher).toHaveCSS('opacity', '0');
  await expect(switcher).toHaveCSS('pointer-events', 'none');

  await scrollTo(page, middle - 1);
  await expect(switcher).toHaveCSS('opacity', '1');
  await scrollTo(page, middle + 3);
  await expect(switcher).toHaveCSS('opacity', '1');
  await scrollTo(page, middle + 20);
  await expect(switcher).toHaveCSS('opacity', '0');

  const bottom = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await scrollTo(page, bottom - 40);
  await expect(switcher).toHaveCSS('opacity', '1');
  await scrollTo(page, bottom);
  await expect(switcher).toHaveCSS('opacity', '1');
  await scrollTo(page, 0);
  await scrollTo(page, 40);
  await expect(switcher).toHaveCSS('opacity', '1');
});

test('the language switch follows the header in tab order', async ({ page }) => {
  await page.goto(base);
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  for (const link of await page.locator('.title-menu a').all()) {
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
  }
  for (const link of await page.locator('.lang-switch a').all()) {
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
  }
});

test('tabbing into the hidden switch reveals every link immediately and keeps focus visible while scrolling', async ({ page }) => {
  const end = await openProject(page);
  const switcher = page.locator('.lang-switch');
  const links = switcher.locator('a');
  // Put the keyboard immediately before the switch without changing the reading position.
  await page.locator('.site-header a').last().evaluate((link: HTMLElement) => link.focus({ preventScroll: true }));
  await scrollTo(page, Math.floor(end / 2));
  await expect(switcher).toHaveCSS('opacity', '0');
  for (const link of await links.all()) {
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    await expect(switcher).toHaveCSS('opacity', '1');
    await expect(switcher).toHaveCSS('transition-duration', '0s');
    await expect(link).toBeInViewport();
  }
  await scrollTo(page, Math.floor(end / 2) + 40);
  await expect(switcher).toHaveCSS('opacity', '1');
});

test('reduced motion skips the animation and a non-scrolling page keeps the switch visible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const end = await openProject(page);
  const switcher = page.locator('.lang-switch');
  await scrollTo(page, Math.floor(end / 2));
  await expect(switcher).toHaveCSS('opacity', '0');
  await expect(switcher).toHaveCSS('transition-duration', '0s');
  await page.setViewportSize({ width: 1440, height: 10000 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
  await expect(switcher).toHaveCSS('opacity', '1');
});

test('the language switch stays visible without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    const end = await openProject(page);
    // rAF callbacks do not run in a context with JavaScript disabled.
    await page.evaluate((top) => window.scrollTo(0, top), Math.floor(end / 2));
    await expect(page.locator('.lang-switch')).toHaveCSS('opacity', '1');
    await expect(page.locator('.lang-switch a').first()).toBeInViewport();
  } finally {
    await context.close();
  }
});

test('an Armenian part of a title is marked as Armenian on a Russian page, and nothing else is', async ({ page }) => {
  await page.goto(`${base}found/primer-proekta-3/`);
  const title = page.locator('.project-head h1');
  await expect(title).toHaveText('Пример проекта 3 (օրինակ)');
  await expect(title.locator('span[lang="hy"]')).toHaveText(' (օրինակ)');
  await expect(title.locator('[lang]')).toHaveCount(1);
  // The longread's story rows name the same project.
  await page.goto(`${base}pokr-ayrum/`);
  const parts = page.locator('.story-title [lang]');
  await expect(parts.first()).toHaveAttribute('lang', 'hy');
  await expect(parts.first()).toHaveText(' (օրինակ)');
  await expect(parts).toHaveCount(await page.locator('.story-title', { hasText: 'օրինակ' }).count());
});

test('an Armenian word inside body prose is marked as Armenian on a Russian page', async ({ page }) => {
  await page.goto(`${base}pokr-ayrum/`);
  const longread = page.locator('.longread-body p', { hasText: 'կարել' });
  await expect(longread.locator('span[lang="hy"]')).toHaveText([' «կարել»']);
  await page.goto(`${base}found/primer-proekta-1/`);
  const history = page.locator('.project-text .prose p', { hasText: 'կարել' });
  await expect(history.locator('span[lang="hy"]')).toHaveText([' «կարել»']);
  await page.goto(`${base}found/primer-proekta-3/`);
  const author = page.locator('.project-text .prose p', { hasText: 'տուն' });
  await expect(author.locator('span[lang="hy"]')).toHaveText([' «տուն»']);
});
