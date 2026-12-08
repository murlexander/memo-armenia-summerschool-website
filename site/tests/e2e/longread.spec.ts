import { expect, test, type Page } from '@playwright/test';

const base = '/memo-armenia-summerschool-website/';
const longread = `${base}pokr-ayrum/`;
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1400;

test('every page carries a share card, and the longread is an article', async ({ page }) => {
  const meta = (property: string) => page.locator(`meta[property="${property}"]`);
  await page.goto(longread);
  await expect(meta('og:type')).toHaveAttribute('content', 'article');
  await expect(meta('og:title')).toHaveAttribute('content', 'Покр Айрум');
  await expect(meta('og:url')).toHaveAttribute('content', /^https:\/\/[^/]+\/memo-armenia-summerschool-website\/pokr-ayrum\/$/);
  await expect(meta('og:locale')).toHaveAttribute('content', 'ru_RU');
  await expect(meta('og:site_name')).toHaveAttribute('content', /Lost & Found/);
  await expect(meta('og:description')).toHaveAttribute('content', /.+/);
  await expect(meta('og:image')).toHaveCount(0);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary');

  await page.goto(base);
  await expect(meta('og:type')).toHaveAttribute('content', 'website');
  await expect(meta('og:url')).toHaveAttribute('content', /\/memo-armenia-summerschool-website\/$/);
  await page.goto(`${base}en/found/`);
  await expect(meta('og:locale')).toHaveAttribute('content', 'en_US');
  await expect(meta('og:url')).toHaveAttribute('content', /\/en\/found\/$/);
});

test('the contents list chapters and the topics of the chapter with stories, once per width', async ({ page }) => {
  await page.goto(longread);
  const details = page.locator('.longread-toc details');
  const rail = page.locator('.longread-rail');
  const list = wide(page) ? rail.locator('.toc-list') : details.locator('.toc-list');
  if (wide(page)) {
    await expect(rail).toBeVisible();
    await expect(details).toBeHidden();
  } else {
    await expect(rail).toBeHidden();
    await expect(details).not.toHaveAttribute('open', '');
    await details.locator('summary').click();
  }
  await expect(list.locator('a')).toHaveText([
    'Пример раздела',
    'Пример раздела с историями',
    'Пример первой истории',
    'Пример второй истории',
    'Пример раздела о команде',
  ]);
  // Every entry leads to a heading of the page.
  for (const href of await list.locator('a').evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''))) {
    await expect(page.locator(`[id="${href.slice(1)}"]`)).toHaveCount(1);
  }
  await list.locator('a', { hasText: 'Пример второй истории' }).click();
  await expect(page).toHaveURL(/#.+$/);
  await expect(page.locator('.section-head', { hasText: 'Пример второй истории' })).toBeInViewport();
  if (wide(page)) await expect(rail.locator('a[aria-current="location"]')).toHaveText('Пример второй истории');
});

test('a heading’s link control copies the address of its section and says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(longread);
  const head = page.locator('.section-head', { hasText: 'Пример первой истории' });
  const link = head.locator('a.section-link');
  await expect(link).toHaveAccessibleName('Скопировать ссылку на раздел «Пример первой истории»');
  await expect(head.locator('h3')).toHaveText('Пример первой истории');
  const id = await head.getAttribute('id');
  await head.hover();
  await link.click();
  await expect(page.getByRole('status').filter({ hasText: 'Ссылка на раздел скопирована' })).toHaveCount(1);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(decodeURIComponent(new URL(copied).hash)).toBe(`#${id}`);
  expect(new URL(copied).pathname).toBe(longread);
  expect(decodeURIComponent(new URL(page.url()).hash)).toBe(`#${id}`);
});

test('a story’s projects are rows that open their pages, and the page links back to the story', async ({ page }) => {
  await page.goto(longread);
  const strips = page.locator('.story-projects');
  await expect(strips).toHaveCount(2);
  const first = strips.first();
  await expect(first).toHaveAccessibleName('Из этой истории выросли');
  await expect(first.locator('a.story-row')).toHaveCount(2);
  const row = first.locator('a.story-row').first();
  await expect(row.locator('.story-title')).toHaveText('Пример проекта 1');
  const box = await row.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await row.click();
  await expect(page.locator('.project-head h1')).toHaveText('Пример проекта 1');

  const back = page.locator('.project-story-link a');
  await expect(back).toContainText('Эта работа выросла из истории „Пример первой истории“');
  await back.click();
  await expect(page).toHaveURL(new RegExp(`${longread}#.+$`));
  await expect(page.locator('.section-head', { hasText: 'Пример первой истории' })).toBeInViewport();
});

test('the ways on lead to the objects, the projects and the map; the random object is a project', async ({ page }) => {
  await page.goto(longread);
  const doors = page.locator('.doors .door-link');
  await expect(doors).toHaveCount(3);
  await expect(doors.nth(0)).toHaveAttribute('href', base);
  // The fixture has one project whose single object is settled; the other two own two objects each.
  await expect(doors.nth(0).locator('.cutout img')).toHaveCount(1);
  await expect(doors.nth(1)).toHaveAttribute('href', `${base}found/`);
  await expect(doors.nth(1)).toContainText('Все 3 проекта');
  await expect(doors.nth(2)).toHaveAttribute('href', '#map');
  await expect(page.locator('#map')).toHaveCount(1);
  await expect(page.locator('a.door-random')).toHaveAttribute('href', new RegExp(`^${base}found/[^/]+/$`));
});

test('the share row links to each network with this page’s address and copies the link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(`${longread}#map`);
  const row = page.locator('.longread-end .share-row');
  await expect(row).toHaveAccessibleName('Поделиться');
  const here = `${new URL(page.url()).origin}${longread}`;
  const hrefs = await row.locator('a[data-share-network]').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs.map((href) => new URL(href).hostname)).toEqual(['t.me', 'wa.me', 'www.facebook.com', 'x.com']);
  for (const href of hrefs) expect(decodeURIComponent(href), href).toContain(here);
  for (const href of hrefs) expect(decodeURIComponent(href), href).not.toContain('#map');
  await expect(row.getByRole('link', { name: 'Поделиться в Telegram' })).toBeVisible();

  await row.getByRole('button', { name: 'Скопировать ссылку' }).click();
  await expect(row.getByRole('status')).toHaveText('Ссылка скопирована');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(here);
});

test('when the clipboard refuses, the share row shows the address to copy by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => ({ writeText: () => Promise.reject(new Error('refused')) }), configurable: true });
  });
  await page.goto(longread);
  const row = page.locator('.longread-end .share-row');
  const field = row.locator('input.share-fallback');
  await expect(field).toBeHidden();
  await row.getByRole('button', { name: 'Скопировать ссылку' }).click();
  await expect(field).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(`${new URL(page.url()).origin}${longread}`);
  await expect(row.getByRole('status')).toHaveText('Скопировать не получилось. Ссылка:');
});

test('Instagram gets the link by the share menu or the clipboard, never a share page', async ({ browser, baseURL }) => {
  // Without a share menu: the link is copied, the visitor is told to paste it, and Instagram opens in a new tab.
  const plain = await browser.newContext({ baseURL, permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    await plain.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true }); });
    await plain.route(/instagram\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>stub</p>' }));
    const page = await plain.newPage();
    await page.goto(longread);
    const row = page.locator('.longread-end .share-row');
    await expect(row.locator('[data-share-native]')).toBeHidden();
    const instagram = row.locator('a[data-share-instagram]');
    await expect(instagram).toHaveAccessibleName('Скопировать ссылку и открыть Instagram, чтобы вставить её там');
    const [popup] = await Promise.all([page.waitForEvent('popup'), instagram.click()]);
    expect(new URL(popup.url()).hostname).toBe('www.instagram.com');
    await expect(row.getByRole('status')).toHaveText('Ссылка скопирована, вставьте её в Instagram');
    await page.bringToFront();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${new URL(page.url()).origin}${longread}`);
  } finally {
    await plain.close();
  }

  const stubShare = () => {
    const shared: unknown[] = [];
    Object.assign(window, { shared });
    Object.defineProperty(Navigator.prototype, 'share', { value: async (data: unknown) => { shared.push(data); }, configurable: true });
  };

  // A desktop share menu has no Instagram in it, so with a mouse Instagram still copies the link.
  const desktop = await browser.newContext({ baseURL, hasTouch: false, isMobile: false, viewport: { width: 1440, height: 900 } });
  try {
    await desktop.addInitScript(stubShare);
    const page = await desktop.newPage();
    await page.goto(longread);
    const row = page.locator('.longread-end .share-row');
    await expect(row.getByRole('button', { name: 'Отправить…' })).toBeVisible();
    await expect(row.locator('a[data-share-instagram]')).toHaveAccessibleName('Скопировать ссылку и открыть Instagram, чтобы вставить её там');
  } finally {
    await desktop.close();
  }

  // On a phone with a share menu: both the first button and Instagram open it, and nothing else happens.
  const sharing = await browser.newContext({ baseURL, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  try {
    await sharing.addInitScript(stubShare);
    const page = await sharing.newPage();
    await page.goto(longread);
    const row = page.locator('.longread-end .share-row');
    await row.getByRole('button', { name: 'Отправить…' }).click();
    const instagram = row.locator('a[data-share-instagram]');
    await expect(instagram).toHaveAccessibleName('Поделиться в Instagram через меню «Отправить»');
    await instagram.click();
    const shared = await page.evaluate(() => (window as unknown as { shared: { url: string }[] }).shared);
    expect(shared.map(({ url }) => url)).toEqual([page.url(), page.url()]);
    expect(page.context().pages()).toHaveLength(1);
  } finally {
    await sharing.close();
  }
});

test('without JavaScript the contents, the share links and the ways on still work', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto(longread);
    await page.locator('.longread-toc summary').click();
    await expect(page.locator('.longread-toc .toc-list a').first()).toBeVisible();
    const row = page.locator('.longread-end .share-row');
    const telegram = await row.locator('a[data-share-network="telegram"]').getAttribute('href');
    expect(decodeURIComponent(telegram ?? '')).toMatch(/https:\/\/[^/]+\/memo-armenia-summerschool-website\/pokr-ayrum\//);
    await expect(row.locator('a[data-share-instagram]')).toBeHidden();
    await expect(page.locator('a.door-random')).toHaveAttribute('href', base);
    const sectionLink = page.locator('a.section-link').first();
    await expect(sectionLink).toHaveAttribute('href', /^#.+/);
  } finally {
    await context.close();
  }
});
