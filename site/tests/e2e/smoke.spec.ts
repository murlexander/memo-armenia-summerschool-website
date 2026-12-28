import { expect, test, type Page } from '@playwright/test';
import { siteBase } from '../../src/lib/build-env.ts';

const base = siteBase();

async function projectPaths(page: Page): Promise<string[]> {
  await page.goto(`${base}found/`);
  return page.locator('.catalogue a').evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).pathname));
}

test('every page loads in all three languages and stays off search engines', async ({ page }) => {
  const paths = [base, `${base}found/`, `${base}pokr-ayrum/`, ...await projectPaths(page)];
  expect(paths.length).toBeGreaterThan(3);
  for (const [lang, prefix] of [['ru', base], ['en', `${base}en/`], ['hy', `${base}hy/`]]) {
    for (const path of paths.map((path) => prefix + path.slice(base.length))) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(page.locator('h1'), path).toHaveCount(1);
      await expect(page.locator('html'), path).toHaveAttribute('lang', lang);
      await expect(page.locator('meta[name="robots"]'), path).toHaveAttribute('content', 'noindex,nofollow,noarchive,noimageindex');
    }
  }
});

test('the menu, the objects on LOST and the language switch lead where they should', async ({ page, request }) => {
  await page.goto(`${base}found/`);
  await page.locator('.title-menu a').first().click();
  await expect(page).toHaveURL(new RegExp(`${base}$`));

  // The script places the objects; until it has, the field is not ready.
  const objects = page.locator('.object-field[data-ready="true"] a[data-testid="field-object"]');
  await expect(objects.first()).toBeVisible();
  const hrefs = await objects.evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  for (const href of new Set(hrefs)) expect((await request.get(href)).status(), href).toBe(200);

  await objects.first().click();
  await expect(page).toHaveURL(new RegExp(`${hrefs[0]}$`));
  await expect(page.locator('.project-head h1')).toBeVisible();

  await page.locator('.lang-switch a[hreflang="en"]').click();
  await expect(page).toHaveURL(new RegExp(`${base}en/${hrefs[0].slice(base.length)}$`));
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('YouTube loads nothing before the visitor presses play', async ({ page }) => {
  const youtubeRequests: string[] = [];
  page.on('request', (request) => {
    if (/youtube|ytimg|googlevideo/.test(new URL(request.url()).hostname)) youtubeRequests.push(request.url());
  });
  const video = page.locator('a[data-youtube-id]');
  let found = false;
  for (const path of await projectPaths(page)) {
    await page.goto(path);
    found = await video.count() > 0;
    if (found) break;
  }
  expect(found, 'a project with a video').toBe(true);
  await page.waitForLoadState('networkidle');
  expect(youtubeRequests).toEqual([]);
  await page.route(/youtube-nocookie\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>stub</p>' }));
  await video.first().click();
  await expect(page.locator('iframe[src*="youtube-nocookie.com/embed/"]')).toHaveCount(1);
});
