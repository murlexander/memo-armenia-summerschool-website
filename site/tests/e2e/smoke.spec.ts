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
  await expect(page.locator('.variant-switch')).toHaveCount(0);
});

// TRIAL (components/keywords/): two options for the keywords, rails first, with a floating switch between them. Each
// takes the list's place on screen, keeps the list for screen readers and stays inside the screen. The rails all go
// one way and show once that they can be dragged; the overheard words fill the first screen.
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
  await page.addInitScript(() => window.localStorage.setItem('kw-rails-moved', '1'));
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

test('home keywords: the rails show once that they can be dragged, until the visitor has moved them', async ({ page }) => {
  await page.goto(base);
  const stage = page.locator('.kw-stage.kw-rails');
  const hint = stage.locator('.kw-rails-hint');
  const opacity = () => hint.evaluate((node) => Number(getComputedStyle(node).opacity));
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  const start = await railPositions(page);
  const height = (await stage.boundingBox())!.height;
  // The handle comes up over the rows, takes them to the left and goes.
  await expect.poll(opacity, { timeout: 4000 }).toBeGreaterThan(0.6);
  await expect.poll(opacity, { timeout: 4000 }).toBe(0);
  const shown = railShift(start, await railPositions(page));
  for (const shift of shown) expect(shift).toBeGreaterThan(60);
  expect(new Set(shown.map((shift) => Math.round(shift))).size).toBe(1);
  expect((await stage.boundingBox())!.height).toBe(height);
  expect(await page.evaluate(() => window.localStorage.getItem('kw-rails-moved'))).toBeNull();

  // Once dragged, it is remembered: the next visit has no demonstration.
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.localStorage.getItem('kw-rails-moved'))).toBe('1');
  await page.reload();
  await expect(stage.locator('.kw-rail-track').first()).toBeVisible();
  const again = await railPositions(page);
  await page.waitForTimeout(2600);
  expect(await opacity()).toBe(0);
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
