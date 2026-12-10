import { expect, test, type Page } from '@playwright/test';

const base = '/memo-armenia-summerschool-website/';
const longread = `${base}pokr-ayrum/`;
// The contents stand beside the text from 960px; the found objects take the margins from 1180px.
const railed = (page: Page) => (page.viewportSize()?.width ?? 0) >= 960;
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1180;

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

test('found objects stand in the margins of a wide screen, clear of the text, and open their projects', async ({ page }) => {
  // The arrangement comes from a seed that is new on every visit. The fixture's text is short and its right margin
  // holds voices and photos, so some seeds find no free place in its one band. The visits here draw known seeds in
  // turn (a new one per draw, so a new visit still gets a new arrangement), which keeps the test from depending on
  // the draw. The placement rules themselves are unit-tested in margin-objects.test.ts.
  await page.addInitScript((seed) => {
    const draw: typeof crypto.getRandomValues = crypto.getRandomValues.bind(crypto);
    const drawKnown: typeof crypto.getRandomValues = (values) => {
      if (!(values instanceof Uint32Array) || values.length !== 1) return draw(values);
      const drawn = Number(sessionStorage.getItem('test-margin-draws') ?? 0);
      sessionStorage.setItem('test-margin-draws', String(drawn + 1));
      values[0] = seed + drawn;
      return values;
    };
    crypto.getRandomValues = drawKnown;
  }, 7);
  await page.goto(longread);
  const aside = page.locator('aside.margin-objects');
  const shown = aside.locator('li:not([hidden])');
  if (!wide(page)) {
    // A phone has no margins: the objects stay out of the page and out of the reading order.
    await expect(aside).toBeHidden();
    await expect(page.getByRole('link', { name: /Латунная пуговица/ })).toHaveCount(0);
    return;
  }
  // The fixture has one project whose single object is settled, and no story names it, so its object can stand
  // beside the text. No project a story's strip shows has an object in the margins, shown or waiting.
  await expect(shown).toHaveCount(1);
  const inStrips = await page.locator('.story-projects a.story-row').evaluateAll((rows) => rows.map((row) => (row as HTMLAnchorElement).pathname));
  const inMargins = await aside.locator('a.margin-object').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).pathname));
  expect(inStrips.length).toBeGreaterThan(0);
  expect(inMargins).toEqual([`${base}found/primer-proekta-2/`]);
  for (const page of inMargins) expect(inStrips).not.toContain(page);
  await expect(aside).toHaveAccessibleName('Найденные предметы на полях');
  const link = shown.locator('a.margin-object');
  await expect(link).toHaveAccessibleName('Латунная пуговица, проект «Пример проекта 2»');
  await expect(link).toBeVisible();

  // The text widens a little when the web font arrives, and the script places the objects again on the next frame.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const geometry = await page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY };
    };
    type Box = ReturnType<typeof box>;
    const hit = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const body = document.querySelector('.longread-body')!;
    const object = box(document.querySelector('.margin-objects li:not([hidden])')!);
    // The contents stay on screen while the text scrolls, so their whole column is taken.
    const rail = { ...box(document.querySelector('.longread-rail-inner')!), top: 0, bottom: Number.MAX_SAFE_INTEGER };
    return {
      object,
      text: box(body),
      overlaps: [box(body), rail, ...[...body.children].map(box)].some((other) => hit(object, other)),
      pageWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
  expect(geometry.overlaps).toBe(false);
  expect(geometry.object.left).toBeGreaterThanOrEqual(0);
  expect(geometry.object.right).toBeLessThanOrEqual(geometry.pageWidth);
  expect(geometry.object.top).toBeGreaterThanOrEqual(geometry.text.top);
  expect(geometry.object.bottom).toBeLessThanOrEqual(geometry.text.bottom);
  // At 1440px the margin has room for a larger object than the small marks of a narrow one.
  expect(geometry.object.right - geometry.object.left).toBeGreaterThanOrEqual(140);
  expect(geometry.object.right - geometry.object.left).toBeLessThanOrEqual(220);
  expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.pageWidth);

  // The arrangement holds: a narrower window puts the objects away, the same width brings them back where they
  // were, and so does coming back from the project.
  const seed = () => page.evaluate(() => JSON.parse(window.sessionStorage.getItem(`longread-margin-objects:${window.location.pathname}`) ?? '{}').seed as number | undefined);
  const place = await shown.getAttribute('style');
  const first = await seed();
  expect(first).toBeGreaterThan(0);
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect(aside).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(shown).toHaveAttribute('style', place!);
  await link.click();
  await expect(page.locator('.project-head h1')).toHaveText('Пример проекта 2');
  await page.goBack();
  await expect(shown).toHaveAttribute('style', place!);
  expect(await seed()).toBe(first);
  // A new visit draws a new arrangement.
  await page.reload();
  await expect(shown).toHaveCount(1);
  expect(await seed()).not.toBe(first);
});

test('the ways on lead to the objects and the projects, each over its pictures; no random-object link', async ({ page }) => {
  await page.goto(longread);
  const doors = page.locator('.doors .door-link');
  await expect(doors).toHaveCount(2);
  await expect(doors.nth(0)).toHaveAttribute('href', base);
  // The fixture has one project whose single object is settled; the other two own two objects each.
  await expect(doors.nth(0).locator('.cutout img')).toHaveCount(1);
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
    expect(decodeURIComponent(telegram ?? '')).toMatch(/https:\/\/[^/]+\/memo-armenia-summerschool-website\/pokr-ayrum\//);
    await expect(row.locator('a[data-share-instagram]')).toBeHidden();
    // The margin objects need the script to find their places; without it there are none.
    await expect(page.locator('aside.margin-objects')).toBeHidden();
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
  const column = (await body.boundingBox())!;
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

test('on a 1280px laptop a voice reaches into the right margin, short of the page edge', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a laptop width');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(longread);
  const column = (await page.locator('.longread-body').boundingBox())!;
  const sheet = (await page.locator('.longread-body figure.voice').first().boundingBox())!;
  expect(sheet.x).toBeCloseTo(column.x, 0);
  expect(sheet.x + sheet.width).toBeGreaterThan(column.x + column.width + 100);
  expect(sheet.x + sheet.width).toBeLessThan(1280 - 16);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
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
