import { expect, test, type Page } from '@playwright/test';
import { layoutMetrics, readingOrder } from '../../src/lib/collage-layout.ts';

import { base } from './base.ts';
import { siteUrl } from '../../src/lib/build-env.ts';

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal scroll').toBeLessThanOrEqual(0);
}

async function projectPaths(page: Page): Promise<string[]> {
  await page.goto(`${base}found/`);
  return page.locator('.catalogue a').evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).pathname));
}

test('every page stays off search engines, in a public build too', async ({ page }) => {
  for (const path of [base, `${base}found/`, `${base}pokr-ayrum/`, `${base}en/`, `${base}hy/found/`]) {
    await page.goto(path);
    await expect(page.locator('meta[name="robots"]'), path).toHaveAttribute('content', 'noindex,nofollow,noarchive,noimageindex');
  }
});

test('every page has an absolute canonical address and language links with x-default', async ({ page }) => {
  for (const path of [base, `${base}found/`, `${base}found/primer-proekta-1/`, `${base}en/found/`, `${base}pokr-ayrum/`]) {
    await page.goto(path);
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical, path).toBe(new URL(path, siteUrl()).href);
    for (const lang of ['en', 'ru', 'hy', 'x-default']) {
      const href = await page.locator(`link[rel="alternate"][hreflang="${lang}"]`).getAttribute('href');
      expect(href, `${path} ${lang}`).toMatch(/^https:\/\//);
    }
    const russian = await page.locator('link[rel="alternate"][hreflang="ru"]').getAttribute('href');
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]'), path).toHaveAttribute('href', russian!);
  }
});

test('there is no sitemap before launch', async ({ request }) => {
  expect((await request.get(`${base}sitemap.xml`)).status()).toBe(404);
});

test('every route renders under the base path without horizontal scroll', async ({ page }) => {
  const routes: Array<[string, string | null]> = [
    [base, 'LOST'],
    [`${base}found/`, 'FOUND'],
    [`${base}pokr-ayrum/`, 'ПОКР АЙРУМ'],
  ];
  for (const path of await projectPaths(page)) routes.push([path, 'FOUND']);
  expect(routes.length).toBeGreaterThan(3);

  for (const [path, current] of routes) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('.title-menu a')).toHaveCount(3);
    if (current) await expect(page.locator('.title-menu a[aria-current]')).toHaveText(current);
    await expectNoHorizontalScroll(page);
  }
});

test('the grain stays put when the page grows, so Chrome counts no layout shift for it', async ({ page }) => {
  // The longread runs past the screen everywhere, so the footer, which the added height would move, is off it.
  await page.goto(`${base}pokr-ayrum/`);
  const shift = await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await frame();
    let total = 0;
    new PerformanceObserver((list) => { for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) total += entry.value; }).observe({ type: 'layout-shift' });
    // Content added below the fold moves nothing on screen; an edge of the grain at a share of the page's height did.
    document.body.append(Object.assign(document.createElement('div'), { style: 'height: 3000px' }));
    await frame();
    await new Promise((resolve) => setTimeout(resolve, 100));
    return total;
  });
  expect(shift).toBe(0);
});

test('the grain is a plain layer: a filter or a blend mode would cost a full-screen pass in every frame', async ({ page }) => {
  await page.goto(base);
  const layer = await page.evaluate(() => {
    const { filter, mixBlendMode, backgroundImage } = getComputedStyle(document.querySelector('.background-grain')!, '::before');
    return { filter, mixBlendMode, drawn: backgroundImage.includes('feTurbulence') };
  });
  expect(layer).toEqual({ filter: 'none', mixBlendMode: 'normal', drawn: true });
});

test('unknown routes get the 404 page', async ({ page }) => {
  const response = await page.goto(`${base}no-such-page/`);
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Страница не найдена');
  await expectNoHorizontalScroll(page);
});

test('the object field places every object as a separate link that resolves', async ({ page, request }) => {
  await page.goto(base);
  const field = page.locator('.object-field[data-ready="true"]');
  await expect(field).toBeVisible();
  const objects = field.locator('a[data-testid="field-object"]');
  const count = await objects.count();
  expect(count).toBeGreaterThan(0);

  const boxes = await objects.evaluateAll((links) => links.map((link) => {
    const style = (link as HTMLElement).style;
    return { x: parseFloat(style.left), y: parseFloat(style.top), width: parseFloat(style.width), height: parseFloat(style.height) };
  }));
  for (const [index, box] of boxes.entries()) {
    expect(box.width).toBeGreaterThanOrEqual(48);
    expect(box.height).toBeGreaterThanOrEqual(48);
    for (const other of boxes.slice(index + 1)) {
      const overlap = box.x < other.x + other.width && box.x + box.width > other.x && box.y < other.y + other.height && box.y + box.height > other.y;
      expect(overlap, 'protected targets overlap').toBe(false);
    }
  }

  const hrefs = await objects.evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).getAttribute('href') ?? ''));
  for (const href of new Set(hrefs)) {
    expect(href.startsWith(`${base}found/`)).toBe(true);
    expect((await request.get(href)).status(), href).toBe(200);
  }
  await expectNoHorizontalScroll(page);
});

test('a hovered object keeps its hover with the pointer near its bottom edge (the picture grows, not the link)', async ({ page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), 'needs a mouse');
  await page.goto(base);
  const card = page.locator('.object-field[data-ready="true"] a[data-testid="field-object"]').first();
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 3);
  const states: boolean[] = [];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(60);
    states.push(await card.evaluate((el) => el.matches(':hover')));
  }
  expect(states.every(Boolean), `hover states ${states}`).toBe(true);
  expect((await card.boundingBox())!.y).toBeCloseTo(box.y, 0);
});

test('the dotted lines under the title hold whole dots from the start of a word to its end, at every width', async ({ page }) => {
  await page.goto(`${base}found/`);
  for (const width of [320, 390, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.locator('.title-menu a > span').evaluateAll((words) => words.map((word) => {
      const box = word.getBoundingClientRect();
      const svg = word.querySelector('.title-dots svg')!.getBoundingClientRect();
      const steps = Number(word.querySelector('.title-dots line')!.getAttribute('pathLength')) - 0.01;
      const gap = svg.width / steps / svg.height - 1; // between two dots, in dots
      return Math.abs(svg.left - svg.height / 2 - box.left) < 0.5 && Math.abs(svg.right + svg.height / 2 - box.right) < 0.5
        && Math.abs(steps - Math.round(steps)) < 1e-6 && gap > 0.85 && gap < 1.15;
    })), `${width}px`).toEqual([true, true, true]);
  }
});

test('under the pointer every linked picture grows by the same small amount around its own middle, and nothing rises or tilts', async ({ page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), 'needs a mouse');
  const pictures: [string, string, string][] = [
    ['', '.object-field[data-ready="true"] a.object-card', '.object-figure'],
    ['found/', 'a.catalogue-tile', '.catalogue-image'],
    ['found/primer-proekta-1/', '.main-photo a.zoomable', 'img'],
    ['found/primer-proekta-5/', '.main-photo a.zoomable', '.main-photo-frame'],
    ['found/primer-proekta-1/', '.process-row a.zoomable, .side-photos a.zoomable', 'img'],
    ['found/primer-proekta-5/', '.project-object-link', 'img'],
    ['found/primer-proekta-1/', '.place-map-open', '.place-map-svg'],
    ['pokr-ayrum/', '.story-row', '.story-thumb'],
    ['pokr-ayrum/', '.door-link:has(.door-cover)', '.door-cover'],
  ];
  for (const [path, links, picture] of pictures) {
    const name = `${path} ${links}`;
    await page.goto(base + path);
    await page.mouse.move(0, 0);
    const link = page.locator(links).first();
    await link.scrollIntoViewIfNeeded();
    const shown = link.locator(picture).first();
    await expect(shown, name).toBeVisible();
    const look = () => shown.evaluate((el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      const { transform, scale } = getComputedStyle(el);
      return { x: left + width / 2 + scrollX, y: top + height / 2 + scrollY, width, transform, scale };
    });
    const still = await look();
    expect(still.scale, name).toBe('none');
    await link.hover();
    await expect.poll(async () => (await look()).scale, name).toBe('1.03');
    const near = await look();
    expect(near.width / still.width, name).toBeCloseTo(1.03, 2);
    expect(Math.abs(near.x - still.x), name).toBeLessThan(0.6);
    expect(Math.abs(near.y - still.y), name).toBeLessThan(0.6);
    expect(near.transform, name).toBe(still.transform);
  }
});

test('the pointer can move onto a hovered object\'s story card, and Escape hides it until the pointer or focus leaves', async ({ page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), 'needs a mouse');
  await page.goto(base);
  const card = page.locator('.object-field[data-ready="true"] .object-card:has(.object-story[data-align="center"])').first();
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await card.boundingBox())!;
  const story = card.locator('.object-story');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(story).toBeVisible();
  const storyBox = (await story.boundingBox())!;
  await page.mouse.move(storyBox.x + storyBox.width / 2, storyBox.y + storyBox.height / 2, { steps: 12 });
  await expect(story).toBeVisible();
  expect(await card.evaluate((el) => el.matches(':hover'))).toBe(true);

  await page.keyboard.press('Escape');
  await expect(story).toBeHidden();
  await page.mouse.move(0, 0);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(story).toBeVisible();
  await page.mouse.move(0, 0);

  await page.keyboard.press('Tab');
  await card.evaluate((el: HTMLElement) => el.focus());
  await expect(story).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(story).toBeHidden();
  await card.evaluate((el: HTMLElement) => el.blur());
  await page.keyboard.press('Tab');
  await card.evaluate((el: HTMLElement) => el.focus());
  await expect(story).toBeVisible();
});

test('every object has one text: the card a pointer shows on LOST, and the line under its cut-out on its project page', async ({ page }, info) => {
  await page.goto(base);
  const cards = page.locator('.object-field[data-ready="true"] a[data-testid="field-object"]');
  await expect(cards.first()).toBeVisible();
  // Each card's text is the object's label, the start of the link's name (one object, one text: Alex, 2026-12-10).
  const texts = await cards.evaluateAll((links) => links.map((link) => ({
    card: link.querySelector('.object-story')?.textContent?.trim() ?? '',
    name: link.querySelector('.visually-hidden')?.textContent?.trim() ?? '',
  })));
  expect(texts.length).toBeGreaterThan(0);
  for (const { card, name } of texts) {
    expect(card).not.toBe('');
    expect(name.startsWith(`${card}, `), `${name} / ${card}`).toBe(true);
  }
  if (!info.project.use.hasTouch) {
    const card = cards.first();
    await card.scrollIntoViewIfNeeded();
    await card.hover();
    await expect(card.locator('.object-story')).toBeVisible();
  }
  const [path] = await projectPaths(page);
  await page.goto(path);
  const object = page.locator('.project-object').first();
  await expect(object.locator('.project-object-name')).not.toBeEmpty();
  await expect(object.locator('p')).toHaveCount(0);
});

test('object → project → Back returns to the field', async ({ page }) => {
  await page.goto(base);
  const first = page.locator('.object-field[data-ready="true"] a[data-testid="field-object"]').first();
  await expect(first).toBeVisible();
  const before = await page.locator('.object-field a[data-testid="field-object"]').evaluateAll((links) => links.map((link) => ({
    id: link.id, style: link.getAttribute('style'),
  })));
  const href = await first.getAttribute('href');
  await first.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator('.project-head h1')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${base}$`));
  await expect(page.locator('.object-field[data-ready="true"] a[data-testid="field-object"]').first()).toBeVisible();
  expect(await page.locator('.object-field a[data-testid="field-object"]').evaluateAll((links) => links.map((link) => ({
    id: link.id, style: link.getAttribute('style'),
  })))).toEqual(before);
});

test('a project page’s back link names the page the visitor came from: LOST, FOUND or ПОКР АЙРУМ', async ({ page }) => {
  const back = page.locator('a.back-link');

  await page.goto(base);
  await page.locator('.object-field[data-ready="true"] a[data-testid="field-object"]').first().click();
  await expect(back).toHaveText('← Все предметы');
  await expect(back).toHaveAttribute('href', base);

  await page.goto(`${base}found/`);
  await page.locator('.catalogue a').first().click();
  await expect(back).toHaveText('← Все проекты');
  await expect(back).toHaveAttribute('href', `${base}found/`);

  // From any part of the longread, here a story's row, the link names the page, not its map.
  await page.goto(`${base}pokr-ayrum/`);
  await page.locator('.story-projects a.story-row').first().click();
  await expect(back).toHaveText('← ПОКР АЙРУМ');
  await expect(back).toHaveAttribute('href', `${base}pokr-ayrum/`);
});

test('the back link goes back in the tab’s history when the page it names is behind it', async ({ page }) => {
  await page.goto(`${base}found/`);
  await page.locator('.catalogue a').first().click();
  await expect(page.locator('.project-head h1')).toBeVisible();
  await page.locator('a.back-link').click();
  await expect(page).toHaveURL(new RegExp(`${base}found/$`));
  // Gone back, not forward to a new copy of FOUND: the project is still ahead in the history.
  expect(await page.evaluate(() => navigation.canGoForward)).toBe(true);
});

test('without the Navigation API the back link still goes back in the tab’s history', async ({ page }) => {
  // Firefox ESR and Safari before 26.2 have no window.navigation; there the link falls back on history.length.
  await page.addInitScript(() => { delete (window as { navigation?: unknown }).navigation; });
  await page.goto(`${base}found/`);
  await page.locator('.catalogue a').first().click();
  await expect(page.locator('.project-head h1')).toBeVisible();
  expect(await page.evaluate(() => 'navigation' in window)).toBe(false);
  const length = await page.evaluate(() => history.length);
  await page.locator('a.back-link').click();
  await expect(page).toHaveURL(new RegExp(`${base}found/$`));
  // Gone back: a new entry for FOUND would have made the history one longer.
  expect(await page.evaluate(() => history.length)).toBe(length);
});

test('in a tab with nothing behind it (a project opened in a new tab), the back link follows its href', async ({ context, baseURL }) => {
  const [path] = await projectPaths(await context.newPage());
  const cases: Array<[string, string, string]> = [
    [base, '← Все предметы', base],
    [`${base}found/`, '← Все проекты', `${base}found/`],
    // A filtered FOUND keeps its filter (FOUND writes the space in its address as +).
    [`${base}found/?studio=Пример студии`, '← Все проекты', `${base}found/?studio=Пример+студии`],
    [`${base}pokr-ayrum/`, '← ПОКР АЙРУМ', `${base}pokr-ayrum/`],
    [`${base}en/pokr-ayrum/`, '← POKR AYRUM', `${base}en/pokr-ayrum/`],
  ];
  for (const [from, label, target] of cases) {
    // A new tab keeps the referrer of the page it was opened from, but has no entry behind it.
    const tab = await context.newPage();
    const project = from.startsWith(`${base}en/`) ? path.replace(base, `${base}en/`) : path;
    await tab.goto(project, { referer: new URL(from, baseURL).href });
    expect(await tab.evaluate(() => navigation.canGoBack)).toBe(false);
    const back = tab.locator('a.back-link');
    await expect(back).toHaveText(label);
    await back.click();
    await expect(tab).toHaveURL(new URL(target, baseURL).href);
    await tab.close();
  }
});

const fieldLinks = (page: Page) => page.locator('.object-field a[data-testid="field-object"]');

async function visualOrder(page: Page) {
  const width = await page.locator('.object-field').evaluate((field) => Math.round(field.getBoundingClientRect().width));
  const boxes = await fieldLinks(page).evaluateAll((links) => links.map((link) => {
    const box = link.getBoundingClientRect();
    return { id: link.getAttribute('data-object')!, x: box.x, y: box.y };
  }));
  return readingOrder(boxes, layoutMetrics(width).nominalWidth * .5).map(({ id }) => id);
}

test('Tab moves through the field in visual reading order', async ({ page }) => {
  await page.goto(base);
  const field = page.locator('.object-field[data-ready="true"]');
  await expect(field).toBeVisible();
  const order = await visualOrder(page);
  await page.locator(`.object-field a[data-object="${order[0]}"]`).focus();
  for (const id of order.slice(1)) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.object)).toBe(id);
  }
});

test('resizing keeps focus and returning to a width restores its reading order and geometry', async ({ page }) => {
  await page.goto(base);
  const field = page.locator('.object-field[data-ready="true"]');
  await expect(field).toBeVisible();
  const first = fieldLinks(page).first();
  const firstId = await first.getAttribute('data-object');
  const focused = field.locator(`a[data-object="${firstId}"]`);
  await first.focus();
  const before = await fieldLinks(page).evaluateAll((links) => links.map((link) => ({
    id: link.id, style: link.getAttribute('style'),
  })));
  expect(await fieldLinks(page).evaluateAll((links) => links.map((link) => link.getAttribute('data-object')))).toEqual(await visualOrder(page));
  const viewport = page.viewportSize()!;
  const initialColumns = await field.getAttribute('data-layout-columns');
  // Cross a density boundary in both test projects, so this requires an actual layout update.
  await page.setViewportSize({ width: viewport.width < 768 ? 1024 : 390, height: viewport.height });
  await expect(field).not.toHaveAttribute('data-layout-columns', initialColumns!);
  await expect(focused).toBeFocused();
  expect(await fieldLinks(page).evaluateAll((links) => links.map((link) => link.getAttribute('data-object')))).toEqual(await visualOrder(page));
  await page.setViewportSize(viewport);
  await expect(field).toHaveAttribute('data-layout-columns', initialColumns!);
  await expect(focused).toBeFocused();
  expect(await fieldLinks(page).evaluateAll((links) => links.map((link) => ({
    id: link.id, style: link.getAttribute('style'),
  })))).toEqual(before);
});

test('the server-rendered object field keeps usable project links without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto(base);
    const image = page.locator('.object-field img').first();
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
    const first = page.locator('.object-field a[data-testid="field-object"]').first();
    await expect(first).toBeVisible();
    const href = await first.getAttribute('href');
    expect(href).toMatch(new RegExp(`^${base}found/`));
    await first.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator('.project-head h1')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('the FOUND filter bar is visible from the start and hides without JavaScript', async ({ browser, baseURL, page }) => {
  await page.goto(`${base}found/`);
  const bar = page.locator('.found-filters');
  await expect(bar).toBeVisible();
  expect(await bar.getAttribute('hidden')).toBeNull();
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const noJs = await context.newPage();
    await noJs.goto(`${base}found/`);
    await expect(noJs.locator('.found-filters')).toBeHidden();
    await expect(noJs.locator('ul.catalogue > li').first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test('without JavaScript a phone reaches every object of the server layout', async ({ browser, baseURL }) => {
  // The server lays the field out for 1024px; on a narrower screen the cards wrap instead of running past its edge.
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL, viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await page.goto(base);
    const links = page.locator('.object-field a[data-testid="field-object"]');
    expect(await links.count()).toBeGreaterThan(0);
    const viewport = await page.evaluate(() => document.documentElement.clientWidth);
    const outside = await links.evaluateAll((cards, width) => cards.flatMap((card) => {
      const box = card.getBoundingClientRect();
      return box.left >= 0 && box.right <= width && box.width >= 48 && box.height >= 48 ? [] : [card.id];
    }), viewport);
    expect(outside, 'links outside the screen or too small').toEqual([]);
    await expectNoHorizontalScroll(page);
  } finally {
    await context.close();
  }
});

test('the field requests no cut-out of the server layout before placing it, and shows that layout if its script fails', async ({ page }) => {
  const loaded = () => page.locator('.object-field img').evaluateAll((images) => images.filter((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0).length);
  // The field script held back (routing also bypasses the cache): the page lays out before the field is placed.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/ObjectField.*\.js$/, async (route) => { await held; await route.continue(); });
  const early: string[] = [];
  page.on('request', (request) => { if (request.resourceType() === 'image') early.push(request.url()); });
  await page.goto(base, { waitUntil: 'commit' });
  await expect(page.locator('.object-field img').first()).toBeAttached();
  await page.waitForTimeout(1000);
  const before = [...early];
  release();
  await expect(page.locator('.object-field[data-ready="true"]')).toBeVisible();
  const cutouts = await page.locator('.object-field :is(img, source)').evaluateAll((elements) => elements.flatMap((element) => [
    element.getAttribute('src') ?? '', ...(element.getAttribute('srcset') ?? '').split(',').map((part) => part.trim().split(/\s+/)[0]),
  ].filter(Boolean).map((url) => new URL(url, location.href).href)));
  expect(before.filter((url) => cutouts.includes(url))).toEqual([]);

  await page.unroute(/ObjectField.*\.js$/);
  await page.route(/ObjectField.*\.js$/, (route) => route.abort());
  await page.goto(base);
  await expect(page.locator('.object-field')).toHaveAttribute('data-ready', 'false');
  await page.locator('.object-field').scrollIntoViewIfNeeded();
  await expect.poll(loaded, { timeout: 6000 }).toBeGreaterThan(0);
  await expect(page.locator('.object-field')).toHaveCSS('opacity', '1');
});

test('a project links its cut-outs back to the field', async ({ page }) => {
  const [path] = await projectPaths(page);
  await page.goto(path);
  const link = page.locator('.project-objects a').first();
  const target = (await link.getAttribute('href')) ?? '';
  expect(target).toMatch(new RegExp(`^${base}#object-o\\d+$`));
  await link.click();
  const id = target.split('#')[1];
  await expect(page.locator(`[id="${id}"]`)).toBeFocused();
  // Top to bottom: sideways, a cut-out's transparent padding may run past the screen's edge.
  await expect.poll(() => page.locator(`[id="${id}"] img`).evaluate((image) => {
    const box = image.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= window.innerHeight;
  })).toBe(true);
});

test('every processed image offers AVIF first, with WebP at the same widths as the fallback', async ({ page }) => {
  const [project] = await projectPaths(page);
  for (const path of [base, `${base}found/`, project]) {
    await page.goto(path);
    const images = await page.locator('img[src*="/_astro/"]').evaluateAll((elements) => elements.map((element) => {
      const image = element as HTMLImageElement;
      const source = image.parentElement?.matches('picture') ? image.parentElement.querySelector('source') : null;
      const candidates = (srcset: string | null | undefined) => (srcset ?? '').split(',').map((candidate) => candidate.trim().split(/\s+/));
      return {
        src: image.getAttribute('src') ?? '',
        webp: candidates(image.getAttribute('srcset') ?? image.getAttribute('src')),
        avif: candidates(source?.getAttribute('srcset')),
        type: source?.getAttribute('type'),
        sizes: [image.getAttribute('sizes'), source?.getAttribute('sizes')],
      };
    }));
    expect(images.length, path).toBeGreaterThan(0);
    for (const image of images) {
      expect(image.type, image.src).toBe('image/avif');
      expect(image.webp.every(([url]) => url.endsWith('.webp')), image.src).toBe(true);
      expect(image.avif.every(([url]) => url.endsWith('.avif')), image.src).toBe(true);
      expect(image.avif.map(([, width]) => width), image.src).toEqual(image.webp.map(([, width]) => width));
      expect(image.sizes[1], image.src).toBe(image.sizes[0]);
    }
  }
});

test('a browser without AVIF fetches only WebP', async ({ browser, baseURL }) => {
  const formats = async (disableAvif: boolean) => {
    const context = await browser.newContext({ baseURL });
    try {
      const page = await context.newPage();
      if (disableAvif) await (await context.newCDPSession(page)).send('Emulation.setDisabledImageTypes', { imageTypes: ['avif'] });
      const fetched = new Set<string>();
      page.on('request', (request) => {
        const match = new URL(request.url()).pathname.match(/\/_astro\/.*\.(avif|webp)$/);
        if (match) fetched.add(match[1]);
      });
      await page.goto(base);
      await expect(page.locator('.object-field[data-ready="true"]')).toBeVisible();
      await page.waitForLoadState('networkidle');
      return [...fetched];
    } finally {
      await context.close();
    }
  };
  expect(await formats(false)).toEqual(['avif']);
  expect(await formats(true)).toEqual(['webp']);
});

test('home shows one text with its keywords and the instruction', async ({ page }) => {
  await page.goto(base);
  await expect(page.locator('.home-lead')).toHaveCount(1);
  await expect(page.locator('.home-lead')).toBeVisible();
  await expect(page.locator('.home-keywords li').first()).toBeAttached();
  await expect(page.locator('.field-instruction')).toBeVisible();
  // The instruction is the page's one instruction, set apart from the keywords by its weight.
  await expect(page.locator('.field-instruction')).toHaveCSS('font-weight', '600');
  await expect(page.locator('.field-instruction')).toHaveCSS('text-align', 'center');
  await expect(page.locator('.variant-switch')).toHaveCount(0);
});

test('home: the lead grows with text-only zoom on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base);
  const size = () => page.locator('.home-lead').evaluate((lead) => parseFloat(getComputedStyle(lead).fontSize));
  const before = await size();
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect(await size()).toBeGreaterThan(before);
});

test('home: the instruction grows with a wide screen and stays smaller than the lead', async ({ page }) => {
  await page.goto(base);
  const sizes: Record<string, { lead: number; instruction: number }> = {};
  for (const [width, height] of [[390, 664], [768, 1024], [900, 600], [1024, 768], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    const type = await page.evaluate(() => ({
      lead: parseFloat(getComputedStyle(document.querySelector('.home-lead')!).fontSize),
      instruction: parseFloat(getComputedStyle(document.querySelector('.field-instruction')!).fontSize),
    }));
    expect(type.instruction, `${width}×${height}`).toBeLessThan(type.lead);
    sizes[width] = type;
  }
  expect(sizes[1440].instruction).toBeGreaterThan(sizes[1024].instruction);
  expect(sizes[1440].instruction).toBeGreaterThanOrEqual(24);
  // Up to 1.75rem and no further.
  expect(sizes[1920].instruction).toBe(28);
});

// The keywords show as rails (components/keywords/Rails.astro): a few large rows that take the list's place on
// screen, keep the list for screen readers and stay inside the screen. They all go one way and show once per browser
// that they can be dragged.

/**
 * The fixture has five keywords and the real list over forty. This serves the home page with a list that long, so
 * that the rails reach their row cap.
 */
const manyKeywords = [
  'ветер', 'гнездо', 'чердак', 'калитка', 'варенье', 'пасека', 'ущелье', 'родник', 'черепица', 'ключ от сарая',
  'старое фото', 'шифоньер', 'кизил', 'перепелка', 'туман над рекой', 'медная проволока', 'обои в цветочек', 'козья тропа',
  'пример', 'находка', 'память', 'деревня', 'голос', 'старая дорога', 'камень у реки', 'вода', 'ржавый гвоздь', 'сад',
  'длинная фраза из нескольких слов подряд', 'письмо', 'забор', 'пыль', 'школьный двор', 'мост', 'тень', 'яблоня',
  'пустой дом', 'эхо', 'колодец', 'соседи', 'горная тропа', 'дождь', 'окно', 'старый автобус', 'поле', 'ночь', 'песня', 'снег',
  'черепица с крыши', 'ключ от старого шкафа', 'туман над ущельем', 'красная нить', 'уроки английского', 'медная руда',
  'чай из горных трав', 'первое фортепиано', 'старые обои', 'строительная сетка', 'половинка чашки под кустом', 'облака',
];
async function withManyKeywords(page: Page) {
  await page.route((url) => url.pathname === base, async (route) => {
    const response = await route.fetch();
    const items = manyKeywords.map((word) => `<li>${word}</li>`).join(' ');
    const html = await response.text();
    const body = html.replace(/(<ul class="home-keywords"[^>]*>)[\s\S]*?(<\/ul>)/, `$1${items}$2`);
    expect(body, 'the keyword list was replaced').not.toBe(html);
    await route.fulfill({ response, body });
  });
}

type Box = { left: number; top: number; right: number; bottom: number };
const boxOf = (page: Page, selector: string): Promise<Box> => page.locator(selector).first().evaluate((node) => {
  const { left, top, right, bottom } = node.getBoundingClientRect();
  return { left, top, right, bottom };
});

/** Records the signal of every listener added with one, so a test can tell that such listeners are gone. */
async function recordListenerSignals(page: Page) {
  await page.addInitScript(() => {
    const signals: AbortSignal[] = [];
    (window as unknown as { listenerSignals: AbortSignal[] }).listenerSignals = signals;
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function addEventListener(this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
      if (typeof options === 'object' && options.signal) signals.push(options.signal);
      return add.call(this, type, listener, options);
    };
  });
}
/** How many listeners added with a signal still listen, and how many there were. */
const listening = (page: Page) => page.evaluate(() => {
  const signals = (window as unknown as { listenerSignals: AbortSignal[] }).listenerSignals;
  return { added: signals.length, left: signals.filter((signal) => !signal.aborted).length };
});

test('home keywords: the rails replace the list on screen and keep it for screen readers', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base);
  const stage = page.locator('.kw-stage.kw-rails');
  await expect(stage).toBeVisible();
  await expect(stage).toHaveAttribute('aria-hidden', 'true');
  expect(await page.locator('.home-keywords li').count()).toBeGreaterThan(1);
  await expect(page.locator('.home-keywords')).toHaveClass(/visually-hidden/);
  await expect(stage.locator('.kw-rail').first()).toBeVisible();
  // Nothing below the stage moves once it stands: its height stays the same while the rows slide.
  const height = (await stage.boundingBox())!.height;
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.waitForTimeout(1500);
  expect((await stage.boundingBox())!.height).toBe(height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('home keywords: rails are the only display, with no switch and no other option behind the address', async ({ page }) => {
  await page.goto(`${base}?keywords=overheard-2`);
  await expect(page.locator('.kw-stage')).toHaveCount(1);
  await expect(page.locator('.kw-stage.kw-rails')).toBeVisible();
  await expect(page.locator('.kw-switch')).toHaveCount(0);
  // The keyboard goes from the skip link straight to the menu.
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.title-menu a').first()).toBeFocused();
});

// Two families (global.css, Base.astro): the sans names and labels, the serif sets long reading text.
const fontFiles = async (page: Page, path: string): Promise<string[]> => {
  const files: string[] = [];
  page.on('requestfinished', (request) => {
    if (request.resourceType() === 'font') files.push(new URL(request.url()).pathname.split('/').pop()!);
  });
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
  page.removeAllListeners('requestfinished');
  return files;
};

test('the reading serif loads only on pages with long text', async ({ page }) => {
  for (const path of [base, `${base}found/`, `${base}hy/`]) {
    const files = await fontFiles(page, path);
    expect(files.some((file) => file.startsWith('noto-sans')), `${path}: ${files.join(' ')}`).toBe(true);
    expect(files.filter((file) => file.startsWith('noto-serif')), path).toEqual([]);
    await expect(page.locator('link[rel="preload"][as="font"]'), path).toHaveCount(1);
  }
  for (const path of [`${base}pokr-ayrum/`, (await projectPaths(page))[0]]) {
    const files = await fontFiles(page, path);
    expect(files.filter((file) => file.startsWith('noto-serif-cyrillic')), `${path}: ${files.join(' ')}`).toHaveLength(1);
    await expect(page.locator('link[rel="preload"][as="font"][href*="noto-serif-cyrillic"]'), path).toHaveCount(1);
    await expect(page.locator('link[rel="preload"][as="font"][href*="noto-serif-latin."]'), path).toHaveCount(1);
  }
});

test('long text is set in the serif at one size, and what names or labels stays in the sans', async ({ page }) => {
  const type = (selector: string) => page.locator(selector).first().evaluate((node) => {
    const style = getComputedStyle(node);
    return { family: style.fontFamily.split(',')[0].replaceAll('"', ''), size: style.fontSize, style: style.fontStyle };
  });
  await page.goto(`${base}pokr-ayrum/`);
  const essay = await type('.longread-body > p');
  expect(essay.family).toBe('Site Serif');
  expect((await type('.voice blockquote')).family).toBe('Site Serif');
  for (const selector of ['.title-menu', '.longread-body .section-head', '.voice-speaker', '.story-projects', '.site-footer']) {
    expect((await type(selector)).family, selector).toBe('Site Sans');
  }
  // The column is as wide as the contents above it and the ways on below it, whichever family counts its 68ch.
  const widths = await page.evaluate(() => ['.longread-layout', '.longread-body > p', '.longread-end'].map((selector) => Math.round(document.querySelector(selector)!.getBoundingClientRect().width)));
  expect(new Set(widths).size, widths.join(' ')).toBe(1);

  // «История проекта» and «От автора» read as the essay does.
  await page.goto((await projectPaths(page))[0]);
  expect(await type('.project-text .prose')).toEqual(essay);
  expect((await type('.project-text h2')).family).toBe('Site Sans');
  expect((await type('.project-facts dd')).family).toBe('Site Sans');
});

/** Each rail's sideways position, and the width after which its words repeat. */
async function railPositions(page: Page): Promise<{ x: number[]; loop: number }> {
  return page.evaluate(() => {
    const sequence = [...document.querySelectorAll('.home-keywords li')].reduce((length, item) => length + `${item.textContent!.trim()} · `.length, 0);
    const tracks = [...document.querySelectorAll<HTMLElement>('.kw-rails .kw-rail-track')];
    return {
      // The script's transform (start, drag, throw) plus the scroll timeline's translate, where the browser has one.
      x: tracks.map((track) => {
        const style = getComputedStyle(track);
        return new DOMMatrix(style.transform).m41 + (parseFloat(style.translate) || 0);
      }),
      loop: tracks[0].getBoundingClientRect().width / (tracks[0].textContent!.length / sequence),
    };
  });
}
/** How far each rail went to the left between two readings, whatever the repeat. */
const railShift = (before: { x: number[]; loop: number }, after: { x: number[] }) =>
  before.x.map((x, row) => (((x - after.x[row]) % before.loop) + before.loop) % before.loop);

for (const timeline of [true, false]) test(`home keywords: every rail goes the same way as the page scrolls, and a drag moves them together (${timeline ? 'scroll timeline' : 'scripted, without a scroll timeline'})`, async ({ page }) => {
  // A visitor who has moved the rails before gets no demonstration, so here only the test moves them.
  await page.addInitScript(() => window.localStorage.setItem('kw-rails-hinted', '1'));
  if (!timeline) {
    await page.addInitScript(() => {
      const supports = CSS.supports.bind(CSS);
      CSS.supports = ((...args: [string]) => (/animation-timeline/.test(args.join(' ')) ? false : supports(...args))) as typeof CSS.supports;
    });
  }
  await page.goto(base);
  await expect(page.locator('.kw-stage.kw-rails[data-scroll-timeline]')).toHaveCount(timeline ? 1 : 0);
  const stage = page.locator('.kw-stage.kw-rails');
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  const start = await railPositions(page);
  expect(start.x.length).toBeGreaterThan(0);

  await page.evaluate(() => window.scrollTo(0, 200));
  await expect.poll(async () => railShift(start, await railPositions(page))[0]).toBeGreaterThan(1);
  const scrolled = await railPositions(page);
  // To the left, a quarter to a third of the scroll: never a row against its neighbour.
  for (const shift of railShift(start, scrolled)) {
    expect(shift).toBeGreaterThanOrEqual(200 * 0.25);
    expect(shift).toBeLessThanOrEqual(200 * 0.35);
  }

  const box = (await stage.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 90, y, { steps: 6 });
  await expect(stage).toHaveAttribute('data-dragging', '');
  await page.mouse.up();
  await expect(stage).not.toHaveAttribute('data-dragging', '');
  for (const shift of railShift(scrolled, await railPositions(page))) expect(Math.abs(shift - 90)).toBeLessThan(1);
});

test('home keywords: a row that comes round to the start of its words goes on without a jump', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('kw-rails-hinted', '1'));
  await page.goto(base);
  const stage = page.locator('.kw-stage.kw-rails');
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  /** Where the first row's character at this place in its text stands on the screen. */
  const charLeft = (index: number) => page.evaluate((index) => {
    const walker = document.createTreeWalker(document.querySelector('.kw-rails .kw-rail-track')!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (index < node.length) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + 1);
        return range.getBoundingClientRect().left;
      }
      index -= node.length;
    }
    throw new Error('past the end');
  }, index);
  const length = await page.evaluate(() => [...document.querySelectorAll('.home-keywords li')].reduce((sum, item) => sum + `${item.textContent!.trim()} · `.length, 0));
  // The first row starts at the start of its words, so a drag of 5px to the right brings it round to them: the words'
  // second time through now stands 5px right of where the first stood.
  const before = await charLeft(0);
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 5, box.y + 10, { steps: 2 });
  await page.mouse.up();
  expect(Math.abs((await charLeft(length)) - before - 5)).toBeLessThan(0.5);
});

test('home keywords: the rails are a step below the lead, with more rows on a narrow screen and two on a short one', async ({ page, isMobile }) => {
  await withManyKeywords(page);
  await page.goto(base);
  const rails = page.locator('.kw-rails .kw-rail');
  // A laptop of 1440×900 has five rows; a phone seven, or six if its screen is shorter than 800 px (this test's phone
  // reports the screen of the desktop it runs on).
  const phoneRows = await page.evaluate(() => (window.screen.height >= 800 ? 7 : 6));
  await expect(rails).toHaveCount(isMobile ? phoneRows : 5);
  // Each row starts elsewhere in the list, so the rows show different words.
  const starts = (await railPositions(page)).x.map((x) => Math.round(x));
  expect(new Set(starts).size).toBe(starts.length);
  // A step below the lead at every width, so they draw less of the eye (Konradova, Alex, 2026-12-16): between two
  // thirds and nine tenths of its size, never larger.
  for (const [width, height] of [[390, 664], [768, 1024], [900, 600], [1024, 768], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    const type = await page.evaluate(() => ({
      rail: parseFloat(getComputedStyle(document.querySelector('.kw-rail')!).fontSize),
      lead: parseFloat(getComputedStyle(document.querySelector('.home-lead')!).fontSize),
    }));
    expect(type.rail / type.lead, `${width}×${height}`).toBeGreaterThanOrEqual(2 / 3);
    expect(type.rail / type.lead, `${width}×${height}`).toBeLessThanOrEqual(0.9);
  }

  // A laptop screen of 1440×900 zoomed to 200%: two rows, and the instruction ends above the floating language switch.
  await page.setViewportSize({ width: 720, height: 450 });
  await expect(rails).toHaveCount(2);
  const instruction = await boxOf(page, '.field-instruction');
  expect(instruction.bottom).toBeLessThanOrEqual((await boxOf(page, '.lang-switch')).top);
  await expectNoHorizontalScroll(page);
});

test('home keywords: seven rows on a phone, five on a tablet or a laptop, four on a large desktop, three on an ultrawide', async ({ browser, baseURL, isMobile }) => {
  test.skip(isMobile, 'sets its own screens');
  const screens = [[390, 844, 7], [360, 740, 6], [768, 1024, 5], [1280, 720, 5], [1440, 900, 5], [1920, 1080, 4], [2560, 1080, 3], [3440, 1440, 3]] as const;
  for (const [width, height, rows] of screens) {
    const context = await browser.newContext({ baseURL, viewport: { width, height }, screen: { width, height } });
    const page = await context.newPage();
    await withManyKeywords(page);
    await page.goto(base);
    await expect(page.locator('.kw-rails .kw-rail'), `${width}×${height}`).toHaveCount(rows);
    // However many rows, the instruction stays on the first screen, above the floating language switch.
    expect((await boxOf(page, '.field-instruction')).bottom, `${width}×${height}`).toBeLessThanOrEqual((await boxOf(page, '.lang-switch')).top);
    await context.close();
  }
});

test('home keywords: a finger that swipes the rails throws them, and they coast on and come to a stop', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'needs a touch screen');
  await page.addInitScript(() => window.localStorage.setItem('kw-rails-hinted', '1'));
  await withManyKeywords(page);
  await page.goto(base);
  const stage = page.locator('.kw-stage.kw-rails');
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  const box = (await stage.boundingBox())!;
  const [x, y] = [Math.round(box.x + box.width * 0.8), Math.round(box.y + box.height / 2)];
  const start = await railPositions(page);
  const touch = await page.context().newCDPSession(page);
  const startTime = Date.now() / 1000;
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }], timestamp: startTime });
  // The finger lifts right after its last move: one that rests first (over a tenth of a second) throws nothing.
  // Fixed event times keep a busy test machine from turning the last move into such a rest.
  for (let step = 1; step <= 6; step += 1) {
    if (step > 1) await page.waitForTimeout(16);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - step * 25, y }], timestamp: startTime + step * 0.016 });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: startTime + 7 * 0.016 });
  const lifted = railShift(start, await railPositions(page));
  // The rows went with the finger, all together, and keep going the same way after it lifts.
  expect(lifted[0]).toBeGreaterThan(100);
  await expect.poll(async () => railShift(start, await railPositions(page))[0]).toBeGreaterThan(lifted[0] + 100);
  // Then they slow to a stop, still together.
  await page.waitForTimeout(2500);
  const stopped = await railPositions(page);
  await page.waitForTimeout(300);
  expect((await railPositions(page)).x).toEqual(stopped.x);
  const shifts = railShift(start, stopped);
  expect(new Set(shifts.map((shift) => Math.round(shift))).size).toBe(1);
});

/** The drag hint's mark, and whether this browser remembers having shown it. */
const railsHint = (page: Page) => ({
  opacity: () => page.locator('.kw-rails-hint').evaluate((node) => Number(getComputedStyle(node).opacity)),
  remembered: () => page.evaluate(() => window.localStorage.getItem('kw-rails-hinted')),
  /**
   * Where the mark stands against the rows, in the rows' font size: its height, and how far its middle is under the
   * nearest line where two rows meet. The white between one row's letters and the next lies just under that line.
   */
  place: () => page.evaluate(() => {
    const mark = document.querySelector('.kw-rails-hint')!.getBoundingClientRect();
    const stage = document.querySelector('.kw-stage')!.getBoundingClientRect();
    const rows = document.querySelectorAll('.kw-rail').length;
    const type = parseFloat(getComputedStyle(document.querySelector('.kw-rail')!).fontSize);
    const middle = (mark.top + mark.bottom) / 2 - stage.top;
    const seam = Math.round(middle / (stage.height / rows));
    return { rows, seam, under: (middle - seam * (stage.height / rows)) / type, tall: mark.height / type, pixels: mark.height, left: mark.left, right: mark.right };
  }),
});
/** The mark hides no letter: it is slim and lies in the white between two rows. */
async function expectMarkBetweenRows(hint: ReturnType<typeof railsHint>) {
  const mark = await hint.place();
  expect(mark.rows).toBeGreaterThan(1);
  expect(mark.seam).toBeGreaterThanOrEqual(1);
  expect(mark.seam).toBeLessThanOrEqual(mark.rows - 1);
  // No taller than the white: 0.36em, or 9px in small type, a little more while it is being pressed.
  expect(Math.min(mark.tall / 0.36, mark.pixels / 9)).toBeLessThanOrEqual(1.16);
  expect(mark.under).toBeGreaterThan(0.05);
  expect(mark.under).toBeLessThan(0.25);
  return mark;
}

test('home keywords: with a mouse, the drag hint plays when the pointer first rests over the rails, once per browser', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a mouse');
  await withManyKeywords(page);
  await recordListenerSignals(page);
  await page.goto(base);
  const stage = page.locator('.kw-stage.kw-rails');
  const hint = railsHint(page);
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  const start = await railPositions(page);
  const height = (await stage.boundingBox())!.height;
  // Nothing plays by itself while the visitor reads the title.
  await page.waitForTimeout(2600);
  expect(await hint.opacity()).toBe(0);
  expect((await railPositions(page)).x).toEqual(start.x);
  expect(await hint.remembered()).toBeNull();

  expect((await listening(page)).left).toBeGreaterThan(0);

  // The pointer comes to rest over the rows: the mark comes up beside it, takes the rows to the left and goes.
  const box = (await stage.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y, { steps: 4 });
  await expect.poll(hint.opacity, { timeout: 3000 }).toBeGreaterThan(0.6);
  // Remembered once shown, not only once the visitor drags, and nothing waits for another moment to show it.
  expect(await hint.remembered()).toBe('1');
  expect((await listening(page)).left).toBe(0);
  // Small and quiet: between two rows, over no letter, and it starts to the left of the pointer.
  const mark = await expectMarkBetweenRows(hint);
  expect(mark.right).toBeLessThan(x);
  await expect.poll(hint.opacity, { timeout: 4000 }).toBe(0);
  const shown = railShift(start, await railPositions(page));
  for (const shift of shown) expect(shift).toBeGreaterThan(40);
  expect(new Set(shown.map((shift) => Math.round(shift))).size).toBe(1);
  expect((await stage.boundingBox())!.height).toBe(height);

  // The next visit has no demonstration, wherever the pointer rests.
  await page.reload();
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  const again = await railPositions(page);
  await page.mouse.move(x + 40, y, { steps: 4 });
  await page.waitForTimeout(1500);
  expect(await hint.opacity()).toBe(0);
  expect((await railPositions(page)).x).toEqual(again.x);
});

test('home keywords: with a mouse, the drag hint also plays the first time a scroll stops with the rails on screen', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a mouse');
  await withManyKeywords(page);
  await page.goto(base);
  const stage = page.locator('.kw-stage.kw-rails');
  const hint = railsHint(page);
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  // The pointer never comes near the rows. A scroll that stops with the rows out of sight shows nothing.
  await page.mouse.move(8, 8);
  await page.mouse.wheel(0, 1600);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(900);
  await page.waitForTimeout(900);
  expect(await hint.opacity()).toBe(0);
  expect(await hint.remembered()).toBeNull();

  // Back up, and the scroll stops with all the rows on screen: the mark plays, between two rows.
  await page.mouse.wheel(0, -1600);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const start = await railPositions(page);
  await expect.poll(hint.opacity, { timeout: 3000 }).toBeGreaterThan(0.6);
  expect(await hint.remembered()).toBe('1');
  await expectMarkBetweenRows(hint);
  await expect.poll(hint.opacity, { timeout: 4000 }).toBe(0);
  for (const shift of railShift(start, await railPositions(page))) expect(shift).toBeGreaterThan(40);

  // Once per browser in all: neither a scroll nor a resting pointer shows it again.
  await page.reload();
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  await page.mouse.wheel(0, 60);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(60);
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await page.waitForTimeout(1500);
  expect(await hint.opacity()).toBe(0);
});

test('home keywords: a visitor who has dragged the rails gets no drag hint', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a mouse');
  await page.goto(base);
  const stage = page.locator('.kw-stage.kw-rails');
  const hint = railsHint(page);
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  const box = (await stage.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y, { steps: 4 });
  await page.mouse.up();
  expect(await hint.remembered()).toBe('1');
  const after = await railPositions(page);
  await page.mouse.move(x + 60, y, { steps: 3 });
  await page.waitForTimeout(1500);
  expect(await hint.opacity()).toBe(0);
  expect((await railPositions(page)).x).toEqual(after.x);
});

test('home keywords: on a touch screen, the drag hint plays once the rails have stood on screen for two seconds, once per browser', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'needs a touch screen');
  await withManyKeywords(page);
  await recordListenerSignals(page);
  await page.goto(base);
  const stage = page.locator('.kw-stage.kw-rails');
  const hint = railsHint(page);
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  const start = await railPositions(page);
  // Not while the visitor reads the title.
  await page.waitForTimeout(1000);
  expect(await hint.opacity()).toBe(0);
  expect(await hint.remembered()).toBeNull();
  // Nor under a finger held still on the page, however long: the wait starts again when it lifts.
  const lead = (await page.locator('.home-lead').boundingBox())!;
  const finger = [{ x: Math.round(lead.x + lead.width / 2), y: Math.round(lead.y + lead.height / 2) }];
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: finger });
  await page.waitForTimeout(3000);
  expect(await hint.opacity()).toBe(0);
  expect(await hint.remembered()).toBeNull();
  expect((await listening(page)).left).toBeGreaterThan(0);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(1200);
  expect(await hint.opacity()).toBe(0);
  await expect.poll(hint.opacity, { timeout: 5000 }).toBeGreaterThan(0.6);
  expect(await hint.remembered()).toBe('1');
  // Between two rows, over no letter; and nothing waits for another moment to show it.
  await expectMarkBetweenRows(hint);
  expect((await listening(page)).left).toBe(0);
  await expect.poll(hint.opacity, { timeout: 4000 }).toBe(0);
  const shown = railShift(start, await railPositions(page));
  for (const shift of shown) expect(shift).toBeGreaterThan(40);
  expect(new Set(shown.map((shift) => Math.round(shift))).size).toBe(1);

  await page.reload();
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  const again = await railPositions(page);
  await page.waitForTimeout(3200);
  expect(await hint.opacity()).toBe(0);
  expect((await railPositions(page)).x).toEqual(again.x);
});

test('home keywords: reduced motion leaves still, readable words', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base);
  await expect(page.locator('.home-keywords li').first()).toBeVisible();
  await expect(page.locator('.kw-stage')).toHaveCount(0);
  // The wrapped list is centred and balanced, like the lead above it and the instruction below.
  await expect(page.locator('.home-keywords')).toHaveCSS('text-align', 'center');
  expect(await page.locator('.home-keywords').evaluate((list) => getComputedStyle(list).textWrapStyle ?? getComputedStyle(list).textWrap)).toBe('balance');
  // A step below the lead, as the rails are.
  expect(parseFloat(await page.locator('.home-keywords').evaluate((list) => getComputedStyle(list).fontSize)))
    .toBeLessThan(parseFloat(await page.locator('.home-lead').evaluate((lead) => getComputedStyle(lead).fontSize)));
});

test('home keywords: in the wrapped list a phrase never breaks across lines, and its dot stays with it', async ({ page }) => {
  // The list as it shows with reduced motion, and without JavaScript.
  await withManyKeywords(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base);
  const list = page.locator('.home-keywords');
  await expect(list.locator('li').first()).toBeVisible();
  const read = await list.evaluate((node) => {
    const line = parseFloat(getComputedStyle(node).lineHeight);
    const items = [...node.children].map((item) => ({ text: item.textContent, box: item.getBoundingClientRect() }));
    return {
      lines: Math.round(node.getBoundingClientRect().height / line),
      // A phrase wider than the screen by itself may wrap inside its own box.
      broken: items.filter((item) => item.box.height > line * 1.5 && item.box.width < node.clientWidth - 1).map((item) => item.text),
      dots: [...node.children].slice(0, -1).filter((item) => getComputedStyle(item, '::after').content.includes('·')).length,
    };
  });
  expect(read.lines).toBeGreaterThan(1);
  expect(read.broken).toEqual([]);
  // The dot is part of the item's own box, so it cannot start a line.
  expect(read.dots).toBe(manyKeywords.length - 1);
  await expect(list.locator('li').first()).toHaveCSS('display', 'inline-block');
  await expectNoHorizontalScroll(page);
});

test('YouTube loads nothing before the visitor presses play', async ({ page }) => {
  const youtubeRequests: string[] = [];
  page.on('request', (request) => {
    if (/youtube|ytimg|googlevideo/.test(new URL(request.url()).hostname)) youtubeRequests.push(request.url());
  });
  let found = false;
  for (const path of await projectPaths(page)) {
    await page.goto(path);
    if (await page.locator('a[data-youtube-id]').count()) {
      found = true;
      break;
    }
  }
  test.skip(!found, 'no YouTube media in this content');
  await page.waitForLoadState('networkidle');
  expect(youtubeRequests).toEqual([]);
  await page.route(/youtube-nocookie\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>stub</p>' }));
  await page.locator('a[data-youtube-id]').first().click();
  await expect(page.locator('iframe[src*="youtube-nocookie.com/embed/"]')).toHaveCount(1);
});

test('English and Armenian mirror every page and the switch keeps the page', async ({ page }) => {
  const projects = await projectPaths(page);
  for (const [lang, place] of [['en', 'POKR AYRUM'], ['hy', 'ՓՈՔՐ ԱՅՐՈՒՄ']] as const) {
    for (const path of ['', 'found/', 'pokr-ayrum/', projects[0].slice(base.length)]) {
      const response = await page.goto(`${base}${lang}/${path}`);
      expect(response?.status(), `${lang}/${path}`).toBe(200);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('.title-place')).toHaveText(place);
      await expect(page.locator('.lang-switch a[aria-current]')).toHaveAttribute('hreflang', lang);
      await expectNoHorizontalScroll(page);
    }
  }
  await page.goto(projects[0]);
  await page.locator('.lang-switch a[hreflang="en"]').click();
  await expect(page).toHaveURL(new RegExp(`${base}en/${projects[0].slice(base.length)}$`));
  await expect(page.locator('.lang-switch a')).toHaveText(['ENG', 'RUS', 'ARM']);
});

test('a studio named on a project page links to FOUND filtered to that studio', async ({ page }) => {
  // The fixture's FOUND lists one project, so it offers no studio chips; the filter's reading of ?studio= is unit-tested.
  await page.goto(`${base}found/primer-proekta-1/`);
  const link = page.locator('.project-facts dd a', { hasText: 'Пример студии' });
  const href = new URL((await link.getAttribute('href')) ?? '', page.url());
  expect(href.pathname).toBe(`${base}found/`);
  expect(href.searchParams.get('studio')).toBe('Пример студии');
});

test('English FOUND labels mediums with capitals, and old Russian studio names still filter', async ({ page }) => {
  await page.goto(`${base}en/found/`);
  const medium = page.locator('.filter-chips[data-filter-group="medium"]');
  for (const [value, label] of [['film', 'Film'], ['mural', 'Mural'], ['installation', 'Installation']] as const) {
    await expect(medium.locator(`[data-value="${value}"]`)).toHaveText(label);
  }
  await medium.locator('[data-value="mural"]').click();
  await expect(page).toHaveURL(new RegExp(`${base}en/found/\\?medium=mural$`));
  await page.goto(`${base}en/found/?studio=${encodeURIComponent('Пример студии')}`);
  await expect(page.locator('ul.catalogue > li:not([hidden])')).toHaveCount(2);
});

test('on a wide screen, turning a FOUND filter on and off moves no tile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}found/`);
  const firstTile = page.locator('ul.catalogue > li:not([hidden])').first();
  const top = async () => (await firstTile.boundingBox())!.y;
  const before = await top();
  await page.locator('.filter-chips[data-filter-group="medium"] .filter-chip[data-value]').first().click();
  await expect(page.locator('[data-filter-count]')).not.toBeEmpty();
  expect(await top()).toBeCloseTo(before, 0);
  await page.locator('[data-filter-reset]').click();
  await expect(page.locator('[data-filter-count]')).toBeEmpty();
  expect(await top()).toBeCloseTo(before, 0);
});

test('every project cover on FOUND fills its square', async ({ page }) => {
  await page.goto(`${base}found/`);
  await expect(page.locator('.catalogue [data-near]')).toHaveCount(0); // a cover has no box until its tile is near the screen
  const misfits = await page.locator('.catalogue-photo').evaluateAll((tiles) => tiles.flatMap((tile) => {
    const img = tile.querySelector('img');
    if (!img) return [];
    // The photo runs a little past the square on every side, so the square cuts off a frame at its edge.
    const a = tile.getBoundingClientRect();
    const b = img.getBoundingClientRect();
    const gap = Math.max(b.left - a.left, b.top - a.top, a.right - b.right, a.bottom - b.bottom);
    return gap > 1 || Math.abs(a.width - a.height) > 1 ? [`${img.getAttribute('src')}: ${gap}`] : [];
  }));
  expect(misfits).toEqual([]);
});

test('an upright main photo is the square of its cover, one that lies flat stands whole, and both open whole', async ({ page }) => {
  for (const [slug, upright] of [['primer-proekta-1', false], ['primer-proekta-3', false], ['primer-proekta-5', true]] as const) {
    await page.goto(`${base}found/${slug}/`);
    const link = page.locator('.main-photo a.zoomable:visible').first();
    const whole = await link.evaluate(async (a: HTMLAnchorElement) => {
      const file = new Image();
      file.src = a.href;
      await file.decode();
      return file.naturalWidth / file.naturalHeight;
    });
    expect(whole < 1, slug).toBe(upright);
    const photo = (await link.locator('img').boundingBox())!;
    const frame = link.locator('.main-photo-frame');
    if (upright) {
      const square = (await frame.boundingBox())!;
      expect(Math.abs(square.width - square.height), slug).toBeLessThan(1);
      expect(photo.width / square.width, slug).toBeCloseTo(1.11, 2);
      expect(photo.height / square.height, slug).toBeCloseTo(1.11, 2);
    } else {
      await expect(frame, slug).toHaveCount(0);
      expect(photo.width / photo.height, slug).toBeCloseTo(whole, 1);
    }
    await link.click();
    const open = (await page.locator('.lightbox-image').boundingBox())!;
    expect(open.width / open.height, slug).toBeCloseTo(whole, 1);
  }
});

test('the language switch takes the FOUND filter along, and lets it go when it is cleared', async ({ page }) => {
  await page.goto(`${base}found/`);
  await page.locator('[data-filter-group="medium"] [data-value]').first().click();
  const filter = new URL(page.url()).search;
  expect(filter).toContain('medium=');
  const english = page.locator('.lang-switch a[hreflang="en"]');
  await expect(english).toHaveAttribute('href', new RegExp(`${filter.replace('?', '\\\\?')}$`));
  await page.locator('[data-filter-reset]').click();
  await expect(english).not.toHaveAttribute('href', /medium=/);
});

test('the full-screen photo never shows one photo under another’s number', async ({ page }) => {
  await page.goto(`${base}found/primer-proekta-1/`);
  const links = page.locator('a.zoomable:visible');
  const large = await links.evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).href));
  await page.route((url) => large.includes(url.href), () => {}); // the full copies never arrive
  await links.first().click();
  await page.locator('.lightbox-next').click();
  await expect(page.locator('.lightbox-count')).toHaveText(/^2 /);
  const shown = await page.locator('.lightbox-image').evaluate((img: HTMLImageElement) => img.currentSrc);
  const own = await links.nth(1).locator('img').evaluate((img: HTMLImageElement) => img.currentSrc);
  expect(['', own]).toContain(shown); // its own copy from the page, or the blurred preview alone
  expect((await page.locator('.lightbox-image').boundingBox())!.width).toBeGreaterThan(100);
});

test('the full-screen photo steps through a project’s photos by button and arrow key, wrapping at the ends', async ({ page }) => {
  await page.goto(`${base}found/primer-proekta-1/`);
  const hrefs = [...new Set(await page.locator('a.zoomable').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href)))];
  expect(hrefs.length, 'the fixture project has several photos').toBeGreaterThan(1);
  const first = page.locator('a.zoomable').first();
  await first.scrollIntoViewIfNeeded();
  await first.click();
  const dialog = page.locator('dialog.lightbox[open]');
  const image = dialog.locator('.lightbox-image');
  await expect(dialog.locator('.lightbox-count')).toHaveText(`1 / ${hrefs.length}`);
  await dialog.locator('.lightbox-next').click();
  await expect(image).toHaveAttribute('src', hrefs[1]);
  await expect(dialog, 'a step does not close the viewer').toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(image).toHaveAttribute('src', hrefs[0]);
  await page.keyboard.press('ArrowLeft');
  await expect(image).toHaveAttribute('src', hrefs[hrefs.length - 1]);
  await expect(dialog.locator('.lightbox-count')).toHaveText(`${hrefs.length} / ${hrefs.length}`);
});

test('a photo link is named by its photo’s alt text and described as opening full screen, and the viewer is named as what it is', async ({ page }) => {
  for (const path of [`${base}found/primer-proekta-1/`, `${base}pokr-ayrum/`]) {
    await page.goto(path);
    const links = page.locator('a.zoomable');
    expect(await links.count(), path).toBeGreaterThan(0);
    for (const link of await links.all()) {
      const alt = (await link.locator('img').getAttribute('alt')) ?? '';
      expect(alt, path).not.toBe('');
      await expect(link).toHaveAccessibleName(alt);
      await expect(link).toHaveAccessibleDescription('Открыть фото во весь экран');
    }
  }
  const photo = page.locator('a.zoomable').first();
  await photo.scrollIntoViewIfNeeded();
  await photo.click();
  await expect(page.locator('dialog.lightbox[open]')).toHaveAccessibleName('Фото во весь экран');
});

test('the day / night switch is a named group, and night shows the lit photo', async ({ page }) => {
  await page.goto(`${base}found/primer-proekta-3/`);
  const group = page.getByRole('radiogroup', { name: 'День и ночь' });
  await expect(group).toHaveCount(1);
  await expect(group.getByRole('radio')).toHaveCount(2);
  await expect(group.getByRole('radio', { name: 'День' })).toBeChecked();
  const day = page.locator('.daynight-frame-day');
  const night = page.locator('.daynight-frame-night');
  await expect(day).toBeVisible();
  await expect(night).toBeHidden();
  // The night photo waits for the page to load, so it does not compete with the first photos.
  await expect.poll(() => night.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const started = await night.locator('img').evaluate((image: HTMLImageElement) => {
    const entry = performance.getEntriesByName(image.currentSrc)[0];
    const load = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).loadEventStart;
    return { request: entry?.startTime ?? -1, load };
  });
  expect(started.load).toBeGreaterThan(0);
  expect(started.request).toBeGreaterThanOrEqual(started.load);
  await expect(night).toBeHidden();
  await group.getByText('Ночь').click();
  await expect(group.getByRole('radio', { name: 'Ночь' })).toBeChecked();
  await expect(night).toBeVisible();
  await expect(day).toBeHidden();
  await expect(night).toHaveAccessibleName('Абстрактная композиция-заглушка ночью: тёмный фон и охристый круг');
});

test('night chosen before its photo arrives, even before the page’s scripts run, keeps the day photo until the night one is ready', async ({ page }) => {
  await page.goto(`${base}found/primer-proekta-3/`);
  const nightImage = page.locator('.daynight-frame-night img');
  await expect.poll(() => nightImage.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const file = await nightImage.evaluate((image: HTMLImageElement) => image.currentSrc);
  // Again with the page's scripts and the night photo held back (routing also bypasses the cache).
  const hold = () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    return { held, release };
  };
  const scripts = hold();
  const photo = hold();
  await page.route(/\/_astro\/.*\.js$/, async (route) => { await scripts.held; await route.continue(); });
  await page.route(file, async (route) => { await photo.held; await route.continue(); });
  await page.reload({ waitUntil: 'commit' });
  const group = page.getByRole('radiogroup', { name: 'День и ночь' });
  const day = page.locator('.daynight-frame-day');
  const night = page.locator('.daynight-frame-night');
  // The tap comes before the scripts: the day photo stays.
  await group.getByText('Ночь').click();
  await expect(group.getByRole('radio', { name: 'Ночь' })).toBeChecked();
  await expect(day).toBeVisible();
  await expect(night).toBeHidden();
  // The scripts run and fetch the photo, which is still on its way: the day photo still stays.
  scripts.release();
  await expect(page.locator('.daynight')).toHaveAttribute('data-night', 'wait');
  await expect(day).toBeVisible();
  await expect(night).toBeHidden();
  photo.release();
  await expect(night).toBeVisible();
  await expect(day).toBeHidden();
  await expect.poll(() => nightImage.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
});

