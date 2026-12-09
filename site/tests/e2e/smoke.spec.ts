import { expect, test, type Page } from '@playwright/test';

const base = '/memo-armenia-summerschool-website/';

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'horizontal scroll').toBeLessThanOrEqual(0);
}

async function projectPaths(page: Page): Promise<string[]> {
  await page.goto(`${base}found/`);
  return page.locator('.catalogue a').evaluateAll((links) => links.map((link) => new URL((link as HTMLAnchorElement).href).pathname));
}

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

test('a hovered object keeps its hover with the pointer near its bottom edge (the lift moves the picture, not the link)', async ({ page }, info) => {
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

test('resizing preserves field order and focus, and returning to a width restores its geometry', async ({ page }) => {
  await page.goto(base);
  const field = page.locator('.object-field[data-ready="true"]');
  await expect(field).toBeVisible();
  const first = field.locator('a[data-testid="field-object"]').first();
  await first.focus();
  const before = await field.locator('a[data-testid="field-object"]').evaluateAll((links) => links.map((link) => ({
    id: link.id, style: link.getAttribute('style'),
  })));
  const viewport = page.viewportSize()!;
  const initialColumns = await field.getAttribute('data-layout-columns');
  // Cross a density boundary in both test projects, so this requires an actual layout update.
  await page.setViewportSize({ width: viewport.width < 768 ? 1024 : 390, height: viewport.height });
  await expect(field).not.toHaveAttribute('data-layout-columns', initialColumns!);
  await expect(first).toBeFocused();
  expect(await field.locator('a[data-testid="field-object"]').evaluateAll((links) => links.map((link) => link.id)))
    .toEqual(before.map(({ id }) => id));
  await page.setViewportSize(viewport);
  await expect(field).toHaveAttribute('data-layout-columns', initialColumns!);
  await expect(first).toBeFocused();
  expect(await field.locator('a[data-testid="field-object"]').evaluateAll((links) => links.map((link) => ({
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

test('a project links its cut-outs back to the field', async ({ page }) => {
  const [path] = await projectPaths(page);
  await page.goto(path);
  const link = page.locator('.project-objects a').first();
  const target = (await link.getAttribute('href')) ?? '';
  expect(target).toMatch(new RegExp(`^${base}#object-o\\d+$`));
  await link.click();
  const id = target.split('#')[1];
  await expect(page.locator(`[id="${id}"]`)).toBeFocused();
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

// TRIAL (components/keywords/): two options for the keywords, rails first, with a floating switch between them. Each
// takes the list's place on screen, keeps the list for screen readers and stays inside the screen. The rails are a
// few large rows that all go one way and show once per browser that they can be dragged; the overheard words, all
// one size, fill the first screen.

/**
 * The fixture has five keywords and the real list over thirty. This serves the home page with a list that long, so
 * that the rails reach their row cap and the overheard stage its full count.
 */
const manyKeywords = [
  'пример', 'находка', 'память', 'деревня', 'голос', 'старая дорога', 'камень у реки', 'вода', 'ржавый гвоздь', 'сад',
  'длинная фраза из нескольких слов подряд', 'письмо', 'забор', 'пыль', 'школьный двор', 'мост', 'тень', 'яблоня',
  'пустой дом', 'эхо', 'колодец', 'соседи', 'горная тропа', 'дождь', 'окно', 'старый автобус', 'поле', 'ночь', 'песня', 'снег',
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
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Overheard words that stand where they would read as one phrase: two on one line closer than 2.5em, or one under
 * the other with less than three quarters of an empty line between them. Where each word stands, without the little
 * way it travels as it comes and goes.
 */
const merged = (page: Page): Promise<string[]> => page.evaluate(() => {
  const words = [...document.querySelectorAll<HTMLElement>('.kw-stage .kw-word')];
  if (!words.length) return [];
  const type = parseFloat(getComputedStyle(words[0]).fontSize);
  const line = parseFloat(getComputedStyle(words[0]).lineHeight);
  const boxes = words.map((word) => ({ x: word.offsetLeft, y: word.offsetTop, w: word.offsetWidth, h: word.offsetHeight, text: word.textContent }));
  const found: string[] = [];
  boxes.forEach((a, index) => boxes.slice(index + 1).forEach((b) => {
    const gapX = Math.max(b.x - a.x - a.w, a.x - b.x - b.w);
    const gapY = Math.max(b.y - a.y - a.h, a.y - b.y - b.h);
    if (gapX >= type * 2.5 - 2 || gapY >= line * 0.75 - 2) return;
    let level = false;
    for (let mine = a.y; mine < a.y + a.h - 1; mine += line) {
      for (let theirs = b.y; theirs < b.y + b.h - 1; theirs += line) if (Math.abs(mine - theirs) < line / 2 - 2) level = true;
    }
    if (level || gapX < type * 0.8 - 2) found.push(`${a.text} | ${b.text}`);
  }));
  return found;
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

const keywordOptions = [
  { name: 'rails', label: 'Вариант 1' },
  { name: 'overheard-2', label: 'Вариант 2' },
];
for (const [index, option] of keywordOptions.entries()) {
  test(`home keywords option «${option.name}» replaces the list on screen and keeps it for screen readers`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(index ? `${base}?keywords=${option.name}` : base);
    const stage = page.locator(`.kw-stage.kw-${option.name}`);
    await expect(stage).toBeVisible();
    await expect(stage).toHaveAttribute('aria-hidden', 'true');
    expect(await page.locator('.home-keywords li').count()).toBeGreaterThan(1);
    await expect(stage.locator('.kw-word, .kw-rail').first()).toBeVisible();
    await expect(page.locator('.kw-switch [aria-current]')).toHaveText(option.label);
    // Nothing below the stage moves once it stands: its height stays the same while the words change.
    const height = (await stage.boundingBox())!.height;
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(1500);
    expect((await stage.boundingBox())!.height).toBe(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test('home keywords: the floating switch moves between the two options, and an unknown name shows the first', async ({ page }) => {
  await page.goto(`${base}?keywords=nothing`);
  await expect(page.locator('.kw-stage.kw-rails')).toBeVisible();
  const option = page.locator('.kw-switch').getByRole('link', { name: 'Вариант 2' });
  await expect(option).toBeVisible();
  await expect(option).toBeInViewport();
  await option.click();
  await expect(page.locator('.kw-stage.kw-overheard-2')).toBeVisible();
  await page.locator('.kw-switch').getByRole('link', { name: 'Вариант 1' }).click();
  await expect(page.locator('.kw-stage.kw-rails')).toBeVisible();
});

test('home keywords: the keyboard reaches the option switch right after the skip link, and the switch still floats at the bottom left', async ({ page }) => {
  await page.goto(base);
  await expect(page.locator('.kw-switch')).toBeVisible();
  const focused = () => page.evaluate(() => {
    const node = document.activeElement!;
    return node.closest('.kw-switch') ? `switch: ${node.textContent}` : node.className;
  });
  const stops: string[] = [];
  for (let press = 0; press < 4; press += 1) {
    await page.keyboard.press('Tab');
    stops.push(await focused());
  }
  expect(stops.slice(0, 3)).toEqual(['skip-link', 'switch: Вариант 1', 'switch: Вариант 2']);
  expect(stops[3]).not.toContain('switch');
  const box = await boxOf(page, '.kw-switch');
  const screen = page.viewportSize()!;
  expect(box.left).toBeLessThanOrEqual(16);
  expect(box.bottom).toBeLessThanOrEqual(screen.height);
  expect(box.bottom).toBeGreaterThan(screen.height - 40);
});

/** Each rail's sideways position, and the width after which its words repeat. */
async function railPositions(page: Page): Promise<{ x: number[]; loop: number }> {
  return page.evaluate(() => {
    const sequence = [...document.querySelectorAll('.home-keywords li')].reduce((length, item) => length + `${item.textContent!.trim()} · `.length, 0);
    const tracks = [...document.querySelectorAll<HTMLElement>('.kw-rails .kw-rail-track')];
    return {
      x: tracks.map((track) => new DOMMatrix(getComputedStyle(track).transform).m41),
      loop: tracks[0].getBoundingClientRect().width / (tracks[0].textContent!.length / sequence),
    };
  });
}
/** How far each rail went to the left between two readings, whatever the repeat. */
const railShift = (before: { x: number[]; loop: number }, after: { x: number[] }) =>
  before.x.map((x, row) => (((x - after.x[row]) % before.loop) + before.loop) % before.loop);

test('home keywords: every rail goes the same way as the page scrolls, and a drag moves them together', async ({ page }) => {
  // A visitor who has moved the rails before gets no demonstration, so here only the test moves them.
  await page.addInitScript(() => window.localStorage.setItem('kw-rails-hinted', '1'));
  await page.goto(base);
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

test('home keywords: the rails are few and as large as the lead: three rows, four on a phone, two on a short screen', async ({ page, isMobile }) => {
  await withManyKeywords(page);
  await page.goto(base);
  const rails = page.locator('.kw-rails .kw-rail');
  await expect(rails).toHaveCount(isMobile ? 4 : 3);
  // Each row starts elsewhere in the list, so the rows show different words.
  const starts = (await railPositions(page)).x.map((x) => Math.round(x));
  expect(new Set(starts).size).toBe(starts.length);
  // Set in the lead's own size at every width, never larger and never smaller.
  for (const [width, height] of [[390, 664], [768, 1024], [900, 600], [1024, 768], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    const type = await page.evaluate(() => ({
      rail: getComputedStyle(document.querySelector('.kw-rail')!).fontSize,
      lead: getComputedStyle(document.querySelector('.home-lead')!).fontSize,
    }));
    expect(type.rail, `${width}×${height}`).toBe(type.lead);
  }

  // A laptop screen of 1440×900 zoomed to 200%: two rows, and the instruction ends above the floating switches.
  await page.setViewportSize({ width: 720, height: 450 });
  await expect(rails).toHaveCount(2);
  const instruction = await boxOf(page, '.field-instruction');
  expect(instruction.bottom).toBeLessThanOrEqual(Math.min((await boxOf(page, '.kw-switch')).top, (await boxOf(page, '.lang-switch')).top));
  await expectNoHorizontalScroll(page);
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

test('home keywords: the overheard option fills the first screen, and the objects start below it', async ({ page }) => {
  await page.goto(`${base}?keywords=overheard-2`);
  const stage = page.locator('.kw-stage.kw-overheard-2');
  await expect(stage.locator('.kw-word').first()).toBeVisible();
  const measure = () => page.evaluate(() => ({
    screen: window.innerHeight,
    intro: document.querySelector('.home-intro')!.getBoundingClientRect().bottom,
    instruction: document.querySelector('.field-instruction')!.getBoundingClientRect().bottom,
    field: document.querySelector('.object-field')!.getBoundingClientRect().top,
    stage: document.querySelector('.kw-stage')!.getBoundingClientRect().height,
  }));
  const first = await measure();
  expect(Math.abs(first.intro - first.screen)).toBeLessThanOrEqual(1);
  expect(first.instruction).toBeLessThanOrEqual(first.screen);
  expect(first.field).toBeGreaterThanOrEqual(first.screen);
  await expect(page.locator('.home-lead')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Остановить слова' })).toBeInViewport();

  // A shorter window: the first screen follows it, and the stage keeps only words that fit.
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: viewport.width, height: viewport.height - 120 });
  await expect.poll(async () => (await measure()).stage).toBe(first.stage - 120);
  const shorter = await measure();
  expect(Math.abs(shorter.intro - shorter.screen)).toBeLessThanOrEqual(1);
  // Where each word stands, without the little way it travels as it comes and goes.
  await expect.poll(() => stage.evaluate((frame) => [...frame.querySelectorAll<HTMLElement>('.kw-word')].filter((word) => (
    word.offsetTop + word.offsetHeight > frame.clientHeight || word.offsetLeft + word.offsetWidth > frame.clientWidth
  )).length)).toBe(0);
  await expectNoHorizontalScroll(page);
});

test('home keywords: the overheard stage keeps several words up, none of them twice', async ({ page }) => {
  await page.goto(`${base}?keywords=overheard-2`);
  const words = page.locator('.kw-stage .kw-word');
  const listed = await page.locator('.home-keywords li').count();
  // As many as the stage has room for, short of the whole list, so that no word is up twice.
  for (let reading = 0; reading < 8; reading += 1) {
    const up = await words.allTextContents();
    expect(new Set(up).size).toBe(up.length);
    expect(up.length).toBeLessThanOrEqual(listed - 1);
    await page.waitForTimeout(400);
  }
  await expect.poll(() => words.count(), { timeout: 6000 }).toBeGreaterThanOrEqual(Math.min(listed - 1, 3));
});

test('home keywords: the pause button and the instruction stand clear of the floating switches at every size', async ({ page }) => {
  await page.goto(`${base}?keywords=overheard-2`);
  const pause = page.getByRole('button', { name: 'Остановить слова' });
  // Tablet, laptop and wide screens, a laptop zoomed to 200%, a short window, a phone upright and held sideways.
  for (const [width, height] of [[1024, 768], [1440, 900], [1920, 1080], [720, 450], [1024, 520], [390, 664], [664, 390]]) {
    await page.setViewportSize({ width, height });
    await expect(pause, `${width}×${height}`).toBeInViewport({ ratio: 1 });
    const [button, instruction, options, languages] = await Promise.all(
      ['.kw-control', '.field-instruction', '.kw-switch', '.lang-switch'].map((selector) => boxOf(page, selector)),
    );
    for (const floating of [options, languages]) {
      expect(overlap(button, floating), `pause button at ${width}×${height}`).toBe(false);
      // Not even touching: the button is in the stage's top corner, the switches at the bottom of the screen.
      expect(floating.top - button.bottom, `pause button at ${width}×${height}`).toBeGreaterThan(24);
    }
    expect(instruction.bottom, `instruction at ${width}×${height}`).toBeLessThanOrEqual(height);
    // The instruction's own line may run the page's width; its words are what must stay clear.
    const words = await page.locator('.field-instruction').evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const { left, top, right, bottom } = range.getBoundingClientRect();
      return { left, top, right, bottom };
    });
    for (const floating of [options, languages]) expect(overlap(words, floating), `instruction at ${width}×${height}`).toBe(false);
  }
});

test('home keywords: the overheard words are all one size and one weight, and blur only a little as they come and go', async ({ page }) => {
  await withManyKeywords(page);
  await page.goto(`${base}?keywords=overheard-2`);
  const words = page.locator('.kw-stage .kw-word');
  await expect.poll(() => words.count()).toBeGreaterThan(3);
  const seen = { type: new Set<string>(), blur: 0 };
  for (let reading = 0; reading < 12; reading += 1) {
    for (const [size, weight, filter] of await words.evaluateAll((nodes) => nodes.map((node) => {
      const style = getComputedStyle(node);
      return [style.fontSize, style.fontWeight, style.filter];
    }))) {
      seen.type.add(`${size} ${weight}`);
      seen.blur = Math.max(seen.blur, Number(/blur\(([\d.]+)px\)/.exec(filter)?.[1] ?? 0));
    }
    await page.waitForTimeout(250);
  }
  expect([...seen.type]).toHaveLength(1);
  expect(seen.blur).toBeGreaterThan(0);
  expect(seen.blur).toBeLessThanOrEqual(3);
});

test('home keywords: no two overheard words stand where they would read as one phrase', async ({ page }) => {
  await withManyKeywords(page);
  // The test's own screen, then a tablet upright, where the critic found the most merged pairs.
  for (const size of [page.viewportSize()!, { width: 768, height: 1024 }]) {
    await page.setViewportSize(size);
    await page.goto(`${base}?keywords=overheard-2`);
    await expect.poll(() => page.locator('.kw-stage .kw-word').count()).toBeGreaterThan(3);
    for (let reading = 0; reading < 14; reading += 1) {
      expect(await merged(page), `${size.width}×${size.height}`).toEqual([]);
      await page.waitForTimeout(300);
    }
  }
});

test('home keywords: a new width keeps the overheard words that still fit', async ({ page, isMobile }) => {
  await withManyKeywords(page);
  await page.goto(`${base}?keywords=overheard-2`);
  const stage = page.locator('.kw-stage.kw-overheard-2');
  const words = stage.locator('.kw-word');
  await expect(words.first()).toBeVisible();
  await page.waitForTimeout(2600);
  const before = await words.evaluateAll((nodes) => {
    for (const node of nodes) node.setAttribute('data-was', '');
    return nodes.length;
  });
  const width = (await stage.boundingBox())!.width;
  // A window a little narrower: a browser's sidebar opening, say.
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: viewport.width - (isMobile ? 16 : 40), height: viewport.height });
  await expect.poll(async () => (await stage.boundingBox())!.width).toBeLessThan(width);
  await page.waitForTimeout(100);
  const kept = await stage.locator('.kw-word[data-was]').count();
  expect(kept, `kept ${kept} of ${before}`).toBeGreaterThanOrEqual(Math.ceil(before * 0.6));
  // Those that stayed stand whole on the narrower stage, and still apart.
  expect(await stage.evaluate((frame) => [...frame.querySelectorAll<HTMLElement>('.kw-word')].filter((word) => (
    word.offsetTop + word.offsetHeight > frame.clientHeight || word.offsetLeft + word.offsetWidth > frame.clientWidth
  )).length)).toBe(0);
  expect(await merged(page)).toEqual([]);
  // The stage fills again by itself.
  await expect.poll(() => words.count(), { timeout: 6000 }).toBeGreaterThanOrEqual(before - 1);
});

test('home keywords: the overheard stage opens half full, and the rest of its words arrive within two seconds', async ({ page }) => {
  await withManyKeywords(page);
  // With the page's timers stopped, the stage shows only the words it opens with.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.goto(`${base}?keywords=overheard-2`);
  const words = page.locator('.kw-stage .kw-word');
  await expect(words.first()).toBeVisible();
  const opening = await words.count();
  expect(opening).toBeGreaterThanOrEqual(2);
  // All of them clear at once: none is still rising or already going.
  for (const opacity of await words.evaluateAll((nodes) => nodes.map((node) => Number(getComputedStyle(node).opacity)))) expect(opacity).toBeGreaterThan(0.95);
  // Two seconds of the page's time: the other half has arrived, one word at a time.
  await page.clock.runFor(2000);
  const full = await words.count();
  expect(full).toBeGreaterThanOrEqual(Math.ceil(opening * 1.5));
  expect(full).toBeLessThanOrEqual(opening * 2);
});

test('home keywords: a phone screen holds about eight overheard words at once', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone');
  await page.setViewportSize({ width: 390, height: 664 });
  await withManyKeywords(page);
  await page.goto(`${base}?keywords=overheard-2`);
  const words = page.locator('.kw-stage .kw-word');
  await expect(words.first()).toBeVisible();
  await page.waitForTimeout(2500);
  // Words that can be read: one still rising out of the fog, or nearly gone back into it, does not count.
  const counts: number[] = [];
  for (let reading = 0; reading < 12; reading += 1) {
    counts.push(await words.evaluateAll((nodes) => nodes.filter((node) => Number(getComputedStyle(node).opacity) > 0.5).length));
    await page.waitForTimeout(400);
  }
  const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
  expect(mean, counts.join(' ')).toBeGreaterThanOrEqual(6);
  expect(mean, counts.join(' ')).toBeLessThanOrEqual(10);
});

test('home keywords: a word under the mouse stays, and the other words go on', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no mouse on a phone');
  await page.goto(`${base}?keywords=overheard-2`);
  const stage = page.locator('.kw-stage');
  const states = () => stage.locator('.kw-word').evaluateAll((words) => words.map((word) => getComputedStyle(word).animationPlayState));
  // Over the stage but over no word, nothing stops.
  await stage.hover({ position: { x: 2, y: 2 } });
  await expect(stage.locator('.kw-word').first()).toBeVisible();
  const word = stage.locator('.kw-word').last();
  await word.hover();
  await expect.poll(async () => (await states()).filter((state) => state === 'paused').length).toBe(1);
  expect((await states()).filter((state) => state === 'running').length).toBeGreaterThan(0);
  await expect(stage).not.toHaveAttribute('data-paused', '');
});

test('home keywords: the overheard words can be paused', async ({ page }) => {
  await page.goto(`${base}?keywords=overheard-2`);
  await page.getByRole('button', { name: 'Остановить слова' }).click();
  await expect(page.locator('.kw-stage')).toHaveAttribute('data-paused', '');
  await page.getByRole('button', { name: 'Запустить слова' }).click();
  await expect(page.locator('.kw-stage')).not.toHaveAttribute('data-paused', '');
});

test('home keywords: reduced motion leaves still, readable words', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base);
  await expect(page.locator('.home-keywords li').first()).toBeVisible();
  await expect(page.locator('.kw-stage')).toHaveCount(0);
  // The wrapped list is centred and balanced, like the lead above it and the instruction below.
  await expect(page.locator('.home-keywords')).toHaveCSS('text-align', 'center');
  expect(await page.locator('.home-keywords').evaluate((list) => getComputedStyle(list).textWrapStyle ?? getComputedStyle(list).textWrap)).toBe('balance');
  await page.goto(`${base}?keywords=overheard-2`);
  const first = page.locator('.kw-stage .kw-word').first();
  await expect(first).toBeVisible();
  const text = await page.locator('.kw-stage').innerText();
  await page.waitForTimeout(600);
  expect(await page.locator('.kw-stage').innerText()).toBe(text);
  await expect(page.getByRole('button', { name: 'Остановить слова' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать другие слова' }).click();
  await expect(first).toBeVisible();
});

test('home keywords: in the wrapped list a phrase never breaks across lines, and its dot stays with it', async ({ page }) => {
  // The list as it shows with reduced motion in the rails option, and without JavaScript.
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
  for (const [lang, place] of [['en', 'POKR AYRUM'], ['hy', 'ՊՈԿՐ ԱՅՐՈՒՄ']] as const) {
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

test('every project cover on FOUND fills its square', async ({ page }) => {
  await page.goto(`${base}found/`);
  const misfits = await page.locator('.catalogue-photo').evaluateAll((tiles) => tiles.flatMap((tile) => {
    const img = tile.querySelector('img');
    if (!img) return [];
    const a = tile.getBoundingClientRect();
    const b = img.getBoundingClientRect();
    const off = Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height));
    return off > 1 || Math.abs(a.width - a.height) > 1 ? [`${img.getAttribute('src')}: ${off}`] : [];
  }));
  expect(misfits).toEqual([]);
});
