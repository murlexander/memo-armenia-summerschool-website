import { expect, test, type Page } from '@playwright/test';

import { base } from './base.ts';
const longread = `${base}pokr-ayrum/`;
// The contents stand beside the text from 960px; the found objects take the margins from 1180px.
const railed = (page: Page) => (page.viewportSize()?.width ?? 0) >= 960;

test('every page carries a share card, and the longread is an article', async ({ page }) => {
  const meta = (property: string) => page.locator(`meta[property="${property}"]`);
  await page.goto(longread);
  await expect(meta('og:type')).toHaveAttribute('content', 'article');
  await expect(meta('og:title')).toHaveAttribute('content', 'Покр Айрум');
  await expect(meta('og:url')).toHaveAttribute('content', new RegExp(`^https://[^/]+${base}pokr-ayrum/$`));
  await expect(meta('og:locale')).toHaveAttribute('content', 'ru_RU');
  await expect(meta('og:site_name')).toHaveAttribute('content', /Lost & Found/);
  await expect(meta('og:description')).toHaveAttribute('content', /.+/);
  await expect(meta('og:image')).toHaveCount(0);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary');

  await page.goto(base);
  await expect(meta('og:type')).toHaveAttribute('content', 'website');
  await expect(meta('og:url')).toHaveAttribute('content', new RegExp(`^https://[^/]+${base}$`));
  await page.goto(`${base}en/found/`);
  await expect(meta('og:locale')).toHaveAttribute('content', 'en_US');
  await expect(meta('og:url')).toHaveAttribute('content', /\/en\/found\/$/);
});

test('the longread and a project describe themselves in the share card, not with the home text', async ({ page }) => {
  const description = () => page.locator('meta[name="description"]').getAttribute('content');
  await page.goto(base);
  const home = await description();
  // FOUND has no text of its own and keeps the home text, not the camp credit line of the footer.
  await page.goto(`${base}found/`);
  expect(await description()).toBe(home);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', home!);
  await page.goto(longread);
  expect(await description()).toBe('Это вымышленный текст-заглушка.');
  expect(await description()).not.toBe(home);
  await page.goto(`${base}found/primer-proekta-1/`);
  expect(await description()).toBe('Это вымышленный текст для проверки вёрстки.');
});

test('the contents list chapters and the topics of the chapter with stories, once per width', async ({ page }) => {
  await page.goto(longread);
  const details = page.locator('.longread-toc details');
  const rail = page.locator('.longread-rail');
  const list = railed(page) ? rail.locator('.toc-list') : details.locator('.toc-list');
  if (railed(page)) {
    await expect(rail).toBeVisible();
    await expect(details).toBeHidden();
    // In the margin the list has its name for a screen reader and no title on the page.
    await expect(rail.getByRole('navigation', { name: 'Содержание' })).toBeVisible();
    await expect(rail.getByText('Содержание')).toHaveCount(0);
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
  if (railed(page)) await expect(rail.locator('a[aria-current="location"]')).toHaveText('Пример второй истории');
});

test('the mark on the contents’ line ends on the link of the section being read', async ({ page }) => {
  test.skip(!railed(page), 'the contents stand beside the text from 960px');
  const rail = page.locator('.longread-rail');
  const current = rail.locator('a[aria-current="location"]');
  // The mark is a piece of the list's line: the link's left edge, 2px wide, as tall as the link.
  const onCurrent = async () => {
    await expect.poll(() => page.evaluate(() => {
      const mark = document.querySelector('.longread-rail .rail-marker')!.getBoundingClientRect();
      const link = document.querySelector('.longread-rail a[aria-current="location"]')?.getBoundingClientRect();
      if (!link) return 'no current link';
      const off = [mark.left - link.left, mark.top - link.top, mark.height - link.height, mark.width - 2];
      return off.every((distance) => Math.abs(distance) < 1) ? 'on the link' : `off by ${off.join(', ')}`;
    })).toBe('on the link');
    await expect(rail.locator('.rail-marker')).toHaveCSS('opacity', '1');
  };

  await page.goto(longread);
  // Above the first chapter nothing is being read, and the mark is not shown.
  await expect(current).toHaveCount(0);
  await expect(rail.locator('.rail-marker')).toHaveCSS('opacity', '0');

  await page.locator('.section-head', { hasText: 'Пример первой истории' }).evaluate((heading) => heading.scrollIntoView());
  await expect(current).toHaveText('Пример первой истории');
  await onCurrent();
  await rail.locator('a', { hasText: 'Пример раздела о команде' }).click();
  await expect(current).toHaveText('Пример раздела о команде');
  await onCurrent();
  await page.mouse.wheel(0, -100000);
  await expect(current).toHaveCount(0);
  await expect(rail.locator('.rail-marker')).toHaveCSS('opacity', '0');

  // Opened at a section, the mark is already there. A list that scrolls in its own box carries the mark with it.
  await page.setViewportSize({ width: 1024, height: 260 });
  const team = await rail.locator('a', { hasText: 'Пример раздела о команде' }).evaluate((link) => link.getAttribute('href')!.slice(1));
  // From another page: the address already ends in this section, so going to it here would reload, and a reload
  // restores the place the wheel had scrolled to instead of going to the section.
  await page.goto('about:blank');
  await page.goto(`${longread}#${team}`);
  await expect(current).toHaveText('Пример раздела о команде');
  await onCurrent();
  await expect(current).toBeInViewport();
  await rail.locator('nav').evaluate((nav) => { nav.scrollTop = 0; });
  await onCurrent();
});

test('after a long jump the contents mark the section being read', async ({ page }) => {
  test.skip(!railed(page), 'the contents stand beside the text from 960px');
  await page.goto(longread);
  // Once the page has settled, End or a scrollbar drag carries the headings past the upper third between two frames.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('.longread-rail a[aria-current="location"]')).toHaveText('Пример раздела о команде');
});

test('a heading is plain text with no link mark, and keeps its id for the contents', async ({ page }) => {
  await page.goto(longread);
  const head = page.locator('.section-head', { hasText: 'Пример первой истории' });
  await expect(head.locator('h3')).toHaveText('Пример первой истории');
  await expect(head.locator('a')).toHaveCount(0);
  expect(await head.getAttribute('id')).toBeTruthy();
});

test('a story’s projects are rows that open their pages, and the page links back to the story', async ({ page }) => {
  await page.goto(longread);
  const strips = page.locator('.story-projects');
  await expect(strips).toHaveCount(3);
  const first = strips.first();
  // Each strip's name adds the story it stands under, and in a story with several strips the strip's first project,
  // so the landmarks tell them apart.
  await expect(first).toHaveAccessibleName('Из этой истории выросли Пример первой истории');
  await expect(strips.nth(1)).toHaveAccessibleName('Из этой истории выросли Пример второй истории Пример проекта 3 (օրինակ)');
  await expect(strips.nth(2)).toHaveAccessibleName('Из этой истории выросли Пример второй истории Пример проекта 1');
  // As the accessibility tree has them: one landmark per strip, no two named alike.
  const snapshot = await page.locator('main').ariaSnapshot();
  const landmarks = snapshot.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('- complementary "Из этой истории выросли'));
  expect(landmarks).toHaveLength(3);
  expect(new Set(landmarks).size, 'every strip has a name of its own').toBe(3);
  await expect(first.locator('a.story-row')).toHaveCount(1);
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

test('a story’s rows show each project’s cover, cropped square', async ({ page }) => {
  await page.goto(longread);
  const thumbs = page.locator('.story-projects .story-thumb');
  await expect(thumbs).toHaveCount(4);
  // Every fixture project has a photo, so no row falls back to its object.
  await expect(thumbs.locator('img.story-photo')).toHaveCount(4);
  await expect(thumbs.locator('.cutout')).toHaveCount(0);
  for (const thumb of await thumbs.all()) {
    await thumb.scrollIntoViewIfNeeded();
    const photo = thumb.locator('img.story-photo');
    await expect(photo).toHaveAttribute('alt', '');
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    // The file itself is square, so the crop is the build's, not the browser's.
    expect(await photo.evaluate((img: HTMLImageElement) => img.naturalWidth / img.naturalHeight)).toBe(1);
    const box = await thumb.boundingBox();
    expect(Math.abs(box!.width - box!.height)).toBeLessThan(1);
    expect(box!.width).toBeGreaterThanOrEqual(64);
  }
});

test('the ways on lead to the objects and the projects, each over its pictures; no random-object link', async ({ page }) => {
  await page.goto(longread);
  const doors = page.locator('.doors .door-link');
  await expect(doors).toHaveCount(2);
  await expect(doors.nth(0)).toHaveAttribute('href', base);
  // The fixture has three projects whose single object is settled; the other two own two objects each.
  await expect(doors.nth(0).locator('.cutout img')).toHaveCount(3);
  await expect(doors.nth(1)).toHaveAttribute('href', `${base}found/`);
  await expect(doors.nth(0)).toHaveText('LOST');
  await expect(doors.nth(1)).toHaveText('FOUND');
  // The settled project's object stands in the row above, so its cover doesn't repeat here.
  const covers = doors.nth(1).locator('.door-cover img');
  expect(await covers.count()).toBeGreaterThan(0);
  await expect(page.locator('.doors a')).toHaveCount(2);
  await expect(page.locator('.doors a[href="#map"]')).toHaveCount(0);
  await expect(page.locator('#map')).toHaveCount(1);
  // The share row comes first, right where the text ends and the margin's share links fade.
  expect(await page.locator('.longread-end').evaluate((end) => end.nextElementSibling?.className)).toBe('ways-on');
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

  const button = row.locator('[data-share-copy]');
  const rowBefore = (await row.boundingBox())!;
  await row.getByRole('button', { name: 'Скопировать ссылку' }).click();
  await expect(button).toHaveAccessibleName('Скопировано');
  await expect(row.getByRole('status')).toHaveText('Ссылка скопирована');
  expect((await row.boundingBox())!.height).toBeCloseTo(rowBefore.height, 1);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(here);
  await expect(button).toHaveAccessibleName('Скопировать ссылку', { timeout: 3000 });
});

test('copying the link in the contents margin says so in place without moving the share links', async ({ page, context }) => {
  test.skip(!railed(page), 'the contents stand beside the text from 960px');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(longread);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 3));
  const row = page.locator('.longread-rail .share-row');
  const button = row.locator('[data-share-copy]');
  const before = (await row.boundingBox())!;
  await button.click();
  await expect(button).toHaveAccessibleName('Скопировано');
  await expect(row.getByRole('status')).toHaveText('Ссылка скопирована');
  expect((await row.boundingBox())!.height).toBeCloseTo(before.height, 1);
  expect((await row.boundingBox())!.y).toBeCloseTo(before.y, 1);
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
    await expect(row.getByRole('button', { name: 'Поделиться…' })).toBeVisible();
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
    await row.getByRole('button', { name: 'Поделиться…' }).click();
    const instagram = row.locator('a[data-share-instagram]');
    await expect(instagram).toHaveAccessibleName('Поделиться в Instagram через меню «Поделиться»');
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
    expect(decodeURIComponent(telegram ?? '')).toMatch(new RegExp(`https://[^/]+${base}pokr-ayrum/`));
    await expect(row.locator('a[data-share-instagram]')).toBeHidden();
  } finally {
    await context.close();
  }
});

test('on an iPad mini on its side the contents stand beside the text, clear of it, and the text keeps one left edge', async ({ browser }) => {
  // Landscape iPad mini with Safari's tab sidebar open leaves about 1063px.
  const context = await browser.newContext({ viewport: { width: 1063, height: 744 }, hasTouch: false, isMobile: false });
  const page = await context.newPage();
  await page.goto(longread);
  const rail = page.locator('.longread-rail');
  await expect(rail).toBeVisible();
  await expect(page.locator('.longread-toc details')).toBeHidden();
  const railBox = (await rail.locator('nav').boundingBox())!;
  const textBox = (await page.locator('.longread-body').boundingBox())!;
  const endBox = (await page.locator('.longread-end').boundingBox())!;
  expect(railBox.x).toBeGreaterThanOrEqual(0);
  expect(railBox.width).toBeGreaterThanOrEqual(170);
  expect(textBox.x - (railBox.x + railBox.width)).toBeGreaterThanOrEqual(32);
  expect(textBox.x + textBox.width).toBeLessThanOrEqual(1063 - 16);
  expect(Math.abs(endBox.x - textBox.x)).toBeLessThan(1);
  // Once the page has scrolled past the top of the rail, the share links hold the bottom of the screen.
  await rail.evaluate((element) => window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY + 200));
  await expect.poll(async () => {
    const share = (await rail.locator('#rail-share').boundingBox())!;
    return Math.abs(744 - 16 - (share.y + share.height));
  }).toBeLessThan(8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1063);
  await context.close();
});

test('text-only zoom at 200% keeps the longread on a 360px phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(longread);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
    document.querySelector('.voice-about')!.textContent = ', бывшая работница вымышленного медеплавильного завода';
    [...document.querySelectorAll('.section-head h2')].find((head) => head.textContent!.includes('команде'))!.textContent = 'Пример раздела о медеплавильном заводе';
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('a quotation is a voice: a sheet of its own with the speaker’s name, apart from the essay text', async ({ page }) => {
  await page.goto(longread);
  const body = page.locator('.longread-body');
  const voices = body.locator('figure.voice');
  await expect(voices).toHaveCount(2);

  // The speaker line above the first quotation is its caption now, without the colon, and no longer a paragraph.
  const named = voices.first();
  await expect(named.locator('figcaption')).toHaveText('Пример рассказчицы, вымышленная жительница');
  await expect(body.locator(':scope > p', { hasText: 'Пример рассказчицы' })).toHaveCount(0);
  // The marks around the whole quotation go (the sheet draws one of its own); the quotation inside keeps its marks.
  await expect(named.locator('blockquote p')).toHaveText(/^Вымышленная цитата.*«Имя стоит над словами».*рисует сам\.$/);
  // A quotation the author's paragraph introduces has no caption.
  await expect(voices.nth(1).locator('figcaption')).toHaveCount(0);
  await expect(voices.nth(1).locator('blockquote')).toHaveText('Вымышленная цитата без строки с именем');

  const look = await named.evaluate((voice) => {
    const quote = getComputedStyle(voice.querySelector('blockquote')!);
    const essay = getComputedStyle(voice.parentElement!.querySelector(':scope > p')!);
    return {
      sheet: getComputedStyle(voice).backgroundColor,
      paper: getComputedStyle(document.body).backgroundColor,
      mark: getComputedStyle(voice, '::before').content,
      quoteSize: parseFloat(quote.fontSize),
      essaySize: parseFloat(essay.fontSize),
      style: quote.fontStyle,
    };
  });
  expect(look.sheet).not.toBe(look.paper);
  expect(look.mark).toBe('"«"');
  expect(look.quoteSize / look.essaySize).toBeCloseTo(1.15, 2);
  expect(look.style).toBe('normal');

  // On a phone the sheet runs from edge to edge of the screen; wider, it keeps the text column's two edges, and from
  // 1180px it reaches into the right margin as far as a wide photo does.
  const width = page.viewportSize()!.width;
  const sheet = (await named.boundingBox())!;
  // The text column is a paragraph's width: from 1180px the body's own box takes in the right margin too.
  const column = (await body.locator(':scope > p').first().boundingBox())!;
  if (width < 560) {
    expect(sheet.x).toBeCloseTo(0, 0);
    expect(sheet.width).toBeCloseTo(width, 0);
    // Its words keep the essay's left edge.
    expect((await named.locator('blockquote').boundingBox())!.x).toBeCloseTo(column.x, 0);
  } else if (width < 1180) {
    expect(sheet.x).toBeCloseTo(column.x, 0);
    expect(sheet.width).toBeCloseTo(column.width, 0);
  } else {
    expect(sheet.x).toBeCloseTo(column.x, 0);
    const wide = body.locator('.media-figure[data-layout="wide"]').first();
    if (await wide.count()) {
      const photo = (await wide.boundingBox())!;
      expect(sheet.x + sheet.width).toBeCloseTo(photo.x + photo.width, 0);
    }
    expect(sheet.x + sheet.width).toBeGreaterThan(column.x + column.width + 100);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});

// The fixture has no side picture, so its photo is copied in before a block: on a side, at a given proportion, with
// no caption. A copy changes no size the page's script watches, so it is told to lay the margin out again.
type Copy = { before: string; side: 'left' | 'right'; ratio: string; drawing?: boolean };
const withPictures = (page: Page, copies: Copy[]) => page.evaluate(async (copies) => {
  const body = document.querySelector('.longread-body')!;
  const photo = body.querySelector('.media-figure')!;
  for (const { before, side, ratio, drawing } of copies) {
    const copy = photo.cloneNode(true) as HTMLElement;
    copy.dataset.layout = side;
    if (drawing) copy.dataset.illustration = '';
    copy.dataset.test = '';
    copy.querySelector('figcaption')?.remove();
    copy.querySelector('img')!.style.aspectRatio = ratio;
    [...body.children].find((child) => child.textContent!.trim().startsWith(before))!.before(copy);
  }
  await document.fonts.ready;
  window.dispatchEvent(new Event('resize'));
  const box = (element: Element) => {
    const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
    return { left, right, top, bottom, width, height };
  };
  type Box = ReturnType<typeof box>;
  const hit = (a: Box, b: Box) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const pictures = [...body.querySelectorAll('[data-test]')];
  const beside = (element: Element) => getComputedStyle(element).float !== 'none' || getComputedStyle(element).position === 'absolute';
  const flow = [...body.children].filter((child) => !beside(child));
  return {
    pictures: pictures.map((picture) => ({ ...box(picture), beside: beside(picture), shown: getComputedStyle(picture).display !== 'none', next: box(picture.nextElementSibling!).top })),
    column: box(body.querySelector(':scope > p')!),
    sheets: [...body.querySelectorAll(':scope > .voice')].map(box),
    // A gap: more space between two blocks of the column than the larger of their margins.
    gaps: flow.slice(1).flatMap((block, index) => {
      const space = box(block).top - box(flow[index]).bottom;
      const margins = Math.max(parseFloat(getComputedStyle(flow[index]).marginBottom), parseFloat(getComputedStyle(block).marginTop), 0);
      return space > margins + 1 ? [`${Math.round(space)}px above «${block.textContent!.trim().slice(0, 30)}»`] : [];
    }),
    // What a picture lies over: another picture, a sheet, a story block, a wide photo, the margin note.
    covered: pictures.flatMap((picture) => [...body.querySelectorAll(':scope > .voice, :scope > .story-projects, :scope > .media-figure, .margin-note')]
      .filter((other) => other !== picture && hit(box(other), box(picture))).map((other) => other.className)),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}, copies);

test('on a tablet a side picture stands between the paragraphs: a photo spans the column, a drawing is small in its middle', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a tablet width');
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto(longread);
  const { pictures, column, sheets, gaps, covered, overflow } = await withPictures(page, [
    { before: 'Вымышленный абзац истории', side: 'right', ratio: '3 / 2' },
    { before: 'Ещё один вымышленный абзац, который', side: 'left', ratio: '3 / 2' },
  ]);
  for (const picture of pictures) {
    expect(picture.beside).toBe(false);
    expect(picture.left).toBeCloseTo(column.left, 0);
    expect(picture.width).toBeCloseTo(column.width, 0);
    expect(picture.next).toBeGreaterThan(picture.bottom);
  }
  for (const sheet of sheets) expect(sheet.width).toBeCloseTo(column.width, 0);
  expect(gaps).toEqual([]);
  expect(covered).toEqual([]);
  expect(overflow).toBeLessThanOrEqual(0);

  const drawing = await page.locator('.longread-body [data-test]').first().evaluate((picture) => {
    (picture as HTMLElement).dataset.illustration = '';
    const { left, right, width } = picture.getBoundingClientRect();
    return { middle: (left + right) / 2, width };
  });
  expect(drawing.width).toBe(300);
  expect(drawing.middle).toBeCloseTo((column.left + column.right) / 2, 0);
});

test('from 1180px margin pictures move up to end above the next sheet, which stays whole, and leave no gap', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the margin shows from 1180px');
  for (const { width, ratio, shrinks } of [{ width: 1440, ratio: '3 / 1', shrinks: false }, { width: 1440, ratio: '2 / 1', shrinks: true }, { width: 1200, ratio: '3 / 2', shrinks: false }]) {
    const at = `${width}px, ${ratio}`;
    await page.setViewportSize({ width, height: 900 });
    await page.goto(longread);
    // The section on the team ends the text: a sheet after it gives its pictures something to end above.
    await page.evaluate(() => document.querySelector('.longread-body')!.append(document.querySelector('.longread-body > .voice')!.cloneNode(true)));
    const { pictures: [first, last], column, sheets, gaps, covered, overflow } = await withPictures(page, [
      { before: 'Вымышленный абзац о том, как студия', side: 'right', ratio },
      { before: 'Последний вымышленный абзац', side: 'right', ratio },
    ]);
    expect(first.beside && last.beside, at).toBe(true);
    expect(first.left, at).toBeCloseTo(column.right + 40, 0);
    // Stacked in the text's order, the last one higher than its paragraph and clear of the sheet.
    expect(last.top, at).toBeGreaterThan(first.bottom + 20);
    expect(last.top, at).toBeLessThan(last.next);
    expect(sheets.at(-1)!.top - last.bottom, at).toBeGreaterThanOrEqual(19);
    const pictureWidths = await page.locator('.longread-body [data-test] img').evaluateAll((images) => images.map((image) => image.getBoundingClientRect().width));
    for (const shown of pictureWidths) {
      if (shrinks) expect(shown, at).toBeLessThan(first.width - 1);
      else expect(shown, at).toBeCloseTo(first.width, 0);
      expect(shown, at).toBeGreaterThanOrEqual(first.width * 0.6 - 1);
    }
    for (const sheet of sheets) expect(sheet.width, at).toBeCloseTo(sheets[0].width, 0);
    expect(sheets[0].width, at).toBeGreaterThan(column.width + 100);
    expect(gaps, at).toEqual([]);
    expect(covered, at).toEqual([]);
    expect(overflow, at).toBeLessThanOrEqual(0);
  }
});

test('from 1180px a side picture with no room beside its text stands between the paragraphs', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the margin shows from 1180px');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(longread);
  // Each is far taller than the one line of text between its heading and the sheet.
  const { pictures, column, sheets, gaps, covered } = await withPictures(page, [
    { before: 'Вымышленный абзац истории', side: 'right', ratio: '3 / 5' },
    { before: 'Ещё один вымышленный абзац, который', side: 'left', ratio: '3 / 5' },
  ]);
  for (const picture of pictures) {
    expect(picture.beside).toBe(false);
    expect(picture.left).toBeCloseTo(column.left, 0);
    expect(picture.width).toBeCloseTo(column.width, 0);
  }
  expect(sheets[0].width).toBeCloseTo(sheets[1].width, 0);
  expect(gaps).toEqual([]);
  expect(covered).toEqual([]);
});

test('from 1180px a drawing with no room beside its text moves down the margin rather than open a gap in it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the margin shows from 1180px');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(longread);
  // Far taller than the one line of text between its heading and the sheet, as is the photo after it.
  const { pictures, column, sheets, gaps, covered } = await withPictures(page, [
    { before: 'Вымышленный абзац истории', side: 'right', ratio: '3 / 5', drawing: true },
    { before: 'Ещё один вымышленный абзац, который', side: 'right', ratio: '3 / 5' },
  ]);
  const [drawing, photo] = pictures;
  expect(drawing.shown).toBe(true);
  expect(drawing.beside).toBe(true);
  expect(drawing.left).toBeGreaterThan(column.right);
  // Past the sheet that ends its own passage, and in the next stretch with room: beside the second story's
  // text, which the photo, standing between the paragraphs, makes tall enough.
  expect(drawing.top).toBeGreaterThan(sheets[0].bottom);
  expect(drawing.bottom).toBeLessThan(sheets[1].top);
  expect(photo.shown).toBe(true);
  expect(photo.beside).toBe(false);
  expect(gaps).toEqual([]);
  expect(covered).toEqual([]);

  // Narrower the drawing stands between the paragraphs, small, where it is written.
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(page.locator('.longread-body [data-test][data-illustration]')).toBeVisible();
});

test('from 1180px the margin waits for the fonts, and their arrival moves neither it nor the text column', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the margin shows from 1180px');
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const arrive of [true, false]) {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/*.woff2', async (route) => {
      await held;
      await (arrive ? route.continue() : route.abort());
    });
    await page.goto(longread, { waitUntil: 'commit' });
    const note = page.locator('.longread-body .margin-note').first();
    const column = page.locator('.longread-body > p').first();
    await note.waitFor({ state: 'attached' });
    await expect(column).toBeVisible();
    await expect(note).toBeHidden();
    const { x, width } = (await column.boundingBox())!;
    release();
    // Shown once the fonts are in, and also when they fail.
    await expect(note).toBeVisible();
    const settled = (await column.boundingBox())!;
    expect([settled.x, settled.width]).toEqual([x, width]);
    await page.unroute('**/*.woff2');
  }
});

test('a margin note follows its paragraph, and from 1180px stands in the right margin without a gap in the text', async ({ page, isMobile }) => {
  for (const width of isMobile ? [360] : [900, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(longread);
    const found = await page.evaluate(async () => {
      const body = document.querySelector('.longread-body')!;
      const note = body.querySelector<HTMLElement>(':scope > p > .margin-note')!;
      const paragraph = note.parentElement!;
      // A wide photo right after the paragraph reaches into the margin, so the note has to end above it.
      const photo = body.querySelector('.media-figure[data-layout="wide"]')!.cloneNode(true) as HTMLElement;
      paragraph.after(photo);
      await document.fonts.ready;
      // Between two wide photos one short paragraph has no room for the note beside it; with more text above, it has.
      window.dispatchEvent(new Event('resize'));
      const cramped = getComputedStyle(note).position;
      for (let count = 0; count < 3; count += 1) paragraph.before(body.querySelector(':scope > p')!.cloneNode(true));
      window.dispatchEvent(new Event('resize'));
      const words = document.createRange();
      words.setStart(paragraph, 0);
      words.setEndBefore(note);
      const [text, noted, block, wide] = [words, note, paragraph, photo].map((part) => part.getBoundingClientRect());
      return {
        role: note.getAttribute('role'),
        cramped,
        position: getComputedStyle(note).position,
        text: { right: text.right, bottom: text.bottom },
        note: { left: noted.left, top: noted.top, bottom: noted.bottom },
        paragraph: { right: block.right, bottom: block.bottom },
        photo: { top: wide.top, right: wide.right },
        photoMargin: parseFloat(getComputedStyle(photo).marginTop),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(found.role).toBe('note');
    expect(found.overflow, `${width}px`).toBeLessThanOrEqual(0);
    if (width < 1180) {
      // In the text: the paragraph's last lines, under its words.
      expect(found.position, `${width}px`).toBe('static');
      expect(found.note.top, `${width}px`).toBeGreaterThanOrEqual(found.text.bottom);
      expect(found.note.bottom, `${width}px`).toBeLessThanOrEqual(found.paragraph.bottom + 1);
    } else {
      // In the margin: right of the text column, higher than its line so that it ends above the photo.
      expect(found.cramped).toBe('static');
      expect(found.position).toBe('absolute');
      expect(found.note.left).toBeGreaterThan(found.paragraph.right + 30);
      expect(found.note.top).toBeLessThan(found.text.bottom);
      expect(found.photo.top - found.note.bottom).toBeGreaterThanOrEqual(19);
      expect(found.paragraph.bottom - found.text.bottom).toBeLessThan(8);
      // The photo starts right below the paragraph and reaches into the margin, under the note.
      expect(found.photo.top - found.paragraph.bottom).toBeLessThanOrEqual(found.photoMargin + 1);
      expect(found.photo.right).toBeGreaterThan(found.note.left + 100);
    }
  }
});

test('on a 1280px laptop a voice reaches into the right margin, short of the page edge', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a laptop width');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(longread);
  const column = (await page.locator('.longread-body > p').first().boundingBox())!;
  const sheet = (await page.locator('.longread-body figure.voice').first().boundingBox())!;
  expect(sheet.x).toBeCloseTo(column.x, 0);
  expect(sheet.x + sheet.width).toBeGreaterThan(column.x + column.width + 100);
  expect(sheet.x + sheet.width).toBeLessThan(1280 - 16);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
});

test('on a wide screen a voice’s words fill its sheet to the right padding', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a desktop width');
  for (const width of [1280, 1512, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(longread);
    const sheet = (await page.locator('.longread-body figure.voice').first().boundingBox())!;
    const quote = (await page.locator('.longread-body figure.voice blockquote').first().boundingBox())!;
    expect(sheet.x + sheet.width - (quote.x + quote.width)).toBeCloseTo(40, 0);
  }
});

test('at the end of the text the share links in the margin dissolve and the contents ride down into their room', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the margin column shows from 960px');
  await page.goto(longread);
  const share = page.locator('.longread-rail .share-row');
  await expect(share).toBeVisible();
  const at = async (fromTop: number) => {
    await page.evaluate((y) => {
      const layout = document.querySelector('.longread-layout')!;
      window.scrollTo(0, layout.getBoundingClientRect().bottom + window.scrollY - y);
    }, fromTop);
    // The script follows the scroll on the next frame.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    return page.evaluate(() => {
      const links = [...document.querySelectorAll('.longread-rail .toc-list a')];
      const rail = document.querySelector('.longread-rail')!.getBoundingClientRect();
      return { first: links[0].getBoundingClientRect().top, last: links.at(-1)!.getBoundingClientRect().bottom, railBottom: rail.bottom };
    });
  };
  // The end of the text stands in the middle of the screen: the column has run out, the share links dissolve,
  // and the list holds its place at the top.
  const middle = await at(page.viewportSize()!.height / 2);
  await expect(share).toBeHidden();
  expect(middle.first).toBeGreaterThanOrEqual(0);
  expect(middle.first).toBeLessThan(60);
  // Further on, the list rests on the column's end, where the share links ended.
  const high = await at(150);
  expect(high.last).toBeLessThanOrEqual(high.railBottom + 1);
  expect(high.last).toBeGreaterThan(high.railBottom - 40);
  // Back up, the share links come back.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(share).toBeVisible();
});

test('a longread photo opens full screen on click and closes on another', async ({ page }) => {
  await page.goto(longread);
  const link = page.locator('.longread-body .media-figure a.zoomable').first();
  await link.scrollIntoViewIfNeeded();
  const href = await link.getAttribute('href');
  expect(href, 'a large copy').toMatch(/\.webp$/);
  await link.click();
  const dialog = page.locator('dialog.lightbox[open]');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.lightbox-image')).toHaveAttribute('src', new RegExp(`${href!.replace(/[.]/g, '\\.')}$`));
  expect(await dialog.locator('.lightbox-image').getAttribute('alt')).toBeTruthy();
  await dialog.click();
  await expect(page.locator('dialog.lightbox[open]')).toHaveCount(0);
});

test('the projects a story names all show, none folded away', async ({ page }) => {
  await page.goto(longread);
  const blocks = page.locator('.story-projects');
  expect(await blocks.count()).toBeGreaterThan(0);
  await expect(page.locator('.story-projects details')).toHaveCount(0);
  for (const row of await page.locator('.story-projects .story-row').all()) {
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeVisible();
  }
});

test('changing the language in the longread keeps the reader’s place, once', async ({ page }) => {
  // The first block of the text that still reaches below a third of the screen, by number: the languages share the blocks.
  const place = () => page.evaluate(() => [...document.querySelector('.longread-body')!.children]
    .findIndex((block) => getComputedStyle(block).position !== 'absolute' && block.getBoundingClientRect().bottom > innerHeight * 0.3 + 1));
  // The test content has the longread in Russian only, so its page stands in for the English one.
  await page.route('**/en/pokr-ayrum/', async (route) => route.fulfill({ response: await route.fetch({ url: route.request().url().replace('/en/', '/') }) }));
  await page.goto(longread);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const blocks = [...document.querySelector('.longread-body')!.children].filter((block) => getComputedStyle(block).position !== 'absolute');
    scrollTo({ top: blocks[Math.floor(blocks.length / 2)].getBoundingClientRect().top + scrollY - innerHeight * 0.3 + 20, behavior: 'instant' });
  });
  const reading = await place();
  expect(reading).toBeGreaterThan(3);
  const english = page.locator('.lang-switch a[hreflang="en"]');
  await english.focus(); // the switch hides while the page scrolls down; the keyboard still reaches it
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/en\/pokr-ayrum\/$/);
  await page.waitForLoadState('load');
  await expect.poll(place).toBe(reading);
  // Only that once: the page opened anew starts at its top.
  await page.goto(longread);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // And from the top, the other language opens at its top.
  await english.click();
  await page.waitForURL(/\/en\/pokr-ayrum\/$/);
  await page.waitForLoadState('load');
  expect(await page.evaluate(() => scrollY)).toBe(0);
});
