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

test('home shows one text with its keywords and the instruction, without a variant switch', async ({ page }) => {
  await page.goto(base);
  await expect(page.locator('.home-lead')).toHaveCount(1);
  await expect(page.locator('.home-lead')).toBeVisible();
  await expect(page.locator('.home-keywords li').first()).toBeAttached();
  await expect(page.locator('.home-keyword-row').first()).toBeVisible();
  await expect(page.locator('.field-instruction')).toBeVisible();
  await expect(page.locator('.variant-switch')).toHaveCount(0);
});

// TRIAL (components/keywords/): each ?keywords= variant takes the ticker's place, keeps the list for screen readers
// and stays inside the screen; an unknown name leaves the ticker.
const keywordVariants = ['rails', 'overheard', 'rails-2', 'rails-3', 'rails-overheard', 'overheard-2', 'overheard-3', 'overheard-rails'];
const selfMoving = ['rails-overheard', 'overheard-2', 'overheard-3', 'overheard-rails'];
for (const variant of keywordVariants) {
  test(`home keywords variant «${variant}» replaces the ticker and keeps the list`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${base}?keywords=${variant}`);
    const stage = page.locator(`.kw-stage.kw-${variant}`);
    await expect(stage).toBeVisible();
    await expect(stage).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('.home-keyword-row')).toHaveCount(0);
    expect(await page.locator('.home-keywords li').count()).toBeGreaterThan(1);
    await expect(stage.locator('.kw-word, .kw-rail').first()).toBeVisible();
    // Nothing below the stage moves once it stands: its height stays the same while the words change.
    const height = (await stage.boundingBox())!.height;
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(1500);
    expect((await stage.boundingBox())!.height).toBe(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test('home keywords: what moves by itself can be paused, and the rails move from the keyboard', async ({ page }) => {
  for (const variant of selfMoving) {
    await page.goto(`${base}?keywords=${variant}`);
    const pause = page.getByRole('button', { name: 'Остановить слова' });
    await pause.click();
    await expect(page.locator('.kw-stage')).toHaveAttribute('data-paused', '');
    await page.getByRole('button', { name: 'Запустить слова' }).click();
    await expect(page.locator('.kw-stage')).not.toHaveAttribute('data-paused', '');
  }
  for (const variant of ['rails-2', 'rails-3', 'rails-overheard']) {
    await page.goto(`${base}?keywords=${variant}`);
    const track = page.locator('.kw-track').first();
    const before = await track.evaluate((node) => getComputedStyle(node).transform);
    const forward = page.getByRole('button', { name: 'Сдвинуть слова вперёд' });
    await forward.focus();
    await expect(forward).toBeVisible();
    await page.keyboard.press('Enter');
    await expect.poll(() => track.evaluate((node) => getComputedStyle(node).transform)).not.toBe(before);
    // No word is ever cut: every word that shows lies wholly inside the screen.
    await page.waitForTimeout(800);
    const cut = await page.evaluate(() => [...document.querySelectorAll('.kw-word[data-in]')].flatMap((node) => {
      const box = node.getBoundingClientRect();
      const whole = box.left >= 0 && box.right <= window.innerWidth;
      return whole ? [] : [`${node.textContent}: ${Math.round(box.left)} to ${Math.round(box.right)} of ${window.innerWidth}`];
    }));
    expect(cut).toEqual([]);
  }
});

test('home keywords: an unknown variant leaves the ticker, and reduced motion leaves still, readable words', async ({ page }) => {
  await page.goto(`${base}?keywords=nothing`);
  await expect(page.locator('.home-keyword-row').first()).toBeVisible();
  await expect(page.locator('.kw-stage')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const variant of ['rails', 'overheard']) {
    await page.goto(`${base}?keywords=${variant}`);
    await expect(page.locator('.home-keywords li').first()).toBeVisible();
    await expect(page.locator('.kw-stage')).toHaveCount(0);
  }
  for (const variant of ['rails-2', 'rails-3', 'rails-overheard']) {
    await page.goto(`${base}?keywords=${variant}`);
    await expect(page.locator('.kw-word[data-in]').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Остановить слова' })).toHaveCount(0);
  }
  for (const variant of ['overheard-2', 'overheard-3', 'overheard-rails']) {
    await page.goto(`${base}?keywords=${variant}`);
    const first = page.locator('.kw-stage .kw-word').first();
    await expect(first).toBeVisible();
    const text = await page.locator('.kw-stage').innerText();
    await page.waitForTimeout(600);
    expect(await page.locator('.kw-stage').innerText()).toBe(text);
    await page.getByRole('button', { name: 'Показать другие слова' }).click();
    await expect(first).toBeVisible();
  }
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

test('the home ticker has a pause button that stops and restarts the words', async ({ page }) => {
  await page.goto(base);
  const pause = page.getByRole('button', { name: 'Остановить слова' });
  await expect(pause).toBeVisible();
  const track = page.locator('.home-keyword-track').first();
  const state = () => track.evaluate((element) => getComputedStyle(element).animationPlayState);
  await page.mouse.move(1, 1);
  expect(await state()).toBe('running');
  await pause.click();
  await expect(page.getByRole('button', { name: 'Запустить слова' })).toBeVisible();
  expect(await state()).toBe('paused');
  await page.getByRole('button', { name: 'Запустить слова' }).click();
  await page.mouse.move(1, 1);
  expect(await state()).toBe('running');
  // With reduced motion the words stand still as a list, so there is nothing to pause.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base);
  await expect(page.locator('.home-keywords li').first()).toBeVisible();
  await expect(page.locator('.home-keyword-pause')).toHaveCount(0);
});
