import { expect, test } from '@playwright/test';
import { base } from './base.ts';

test('a link is fetched ahead on hover or focus, never a full-size photo, and nothing on a touch screen', async ({ page }, info) => {
  if (info.project.use.hasTouch) {
    await page.goto(`${base}found/primer-proekta-1/`);
    await page.mouse.wheel(0, 2000);
    await page.waitForTimeout(1000);
    await expect(page.locator('link[rel="prefetch"]')).toHaveCount(0);
    return;
  }
  await page.goto(`${base}found/`);
  await expect(page.locator('link[rel="prefetch"]')).toHaveCount(0);
  const tiles = page.locator('.catalogue a');
  await tiles.first().hover();
  const hovered = await tiles.first().getAttribute('href');
  await expect(page.locator('link[rel="prefetch"]')).toHaveAttribute('href', new RegExp(`${hovered}$`), { timeout: 3000 });
  await tiles.nth(1).focus();
  const focused = await tiles.nth(1).getAttribute('href');
  await expect(page.locator(`link[rel="prefetch"][href$="${focused}"]`)).toHaveCount(1, { timeout: 3000 });

  await page.goto(`${base}found/primer-proekta-1/`);
  for (const photo of await page.locator('a.zoomable').all()) {
    if (await photo.isVisible()) await photo.hover();
  }
  await page.waitForTimeout(500);
  await expect(page.locator('link[rel="prefetch"]')).toHaveCount(0);
});
