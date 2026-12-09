import { expect, test } from '@playwright/test';

const base = '/memo-armenia-summerschool-website/';

for (const lang of ['', 'en/']) {
  test(`the map of places on /${lang}pokr-ayrum/ links to project pages`, async ({ page, request }) => {
    await page.goto(`${base}${lang}pokr-ayrum/`);
    const map = page.locator('#map');
    await expect(map.locator('h2')).toHaveCount(1);
    await expect(map.locator('.pm-marker').first()).toBeAttached();

    const links = map.locator('.place-map-list a');
    expect(await links.count()).toBeGreaterThan(0);
    for (const box of await links.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height))) {
      expect(box).toBeGreaterThanOrEqual(48);
    }
    const hrefs = new Set(await links.evaluateAll((elements) => elements.map((element) => element.getAttribute('href') ?? '')));
    for (const href of hrefs) {
      expect(href.startsWith(`${base}${lang}found/`), href).toBe(true);
      expect((await request.get(href)).status(), href).toBe(200);
    }

    // Russian place names never show on the English page.
    if (lang) await expect(map.locator('.place-map-lists')).not.toContainText('Пример');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

for (const lang of ['', 'en/']) {
  test(`a marker on /${lang}pokr-ayrum/ leads to its row in the list`, async ({ page }) => {
    await page.goto(`${base}${lang}pokr-ayrum/`);
    const map = page.locator('#map');
    const url = page.url();
    const sticky = await map.locator('.place-map-main').evaluate((element) => getComputedStyle(element).position === 'sticky');

    // Clicking scrolls to the row and highlights it, without leaving the page; a wide screen keeps the drawing in view.
    const last = map.locator('.pm-marker').last();
    const id = await last.getAttribute('data-place');
    await last.click();
    const row = map.locator(`#place-${id}`);
    await expect(row).toHaveAttribute('data-active', '');
    await expect(row).toBeInViewport();
    if (sticky) await expect(map.locator('.place-map-figure')).toBeInViewport({ ratio: 1 });
    expect(page.url()).toBe(url);

    // Enter on a focused marker does the same and moves focus to the row.
    const first = map.locator('.pm-marker').first();
    const firstId = await first.getAttribute('data-place');
    await first.focus();
    await page.keyboard.press('Enter');
    const firstRow = map.locator(`#place-${firstId}`);
    await expect(firstRow).toHaveAttribute('data-active', '');
    await expect(firstRow).toBeInViewport();
    expect(await page.evaluate((rowId) => document.getElementById(rowId)?.contains(document.activeElement), `place-${firstId}`)).toBe(true);
    expect(page.url()).toBe(url);
  });
}

test('a marker of one project opens its page: a mouse at once, a finger on its second tap', async ({ page }, testInfo) => {
  await page.goto(`${base}pokr-ayrum/`);
  const map = page.locator('#map');
  const marker = map.locator('.pm-marker[data-direct]').first();
  const href = await marker.getAttribute('href');
  expect(href).toMatch(new RegExp(`^${base}found/`));
  // Places of several projects, and notes, still lead to their row.
  for (const other of await map.locator('.pm-marker:not([data-direct])').all()) expect(await other.getAttribute('href')).toMatch(/^#place-/);
  const id = await marker.getAttribute('data-place');
  await marker.scrollIntoViewIfNeeded();
  if (testInfo.project.name === 'mobile-360') {
    const tap = () => marker.locator('.pm-dot').evaluate((dot) => {
      const box = dot.getBoundingClientRect();
      dot.dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, detail: 1, pointerType: 'touch' }));
    });
    await tap();
    await expect(map.locator(`#place-${id}`)).toHaveAttribute('data-active', '');
    expect(new URL(page.url()).pathname).toBe(`${base}pokr-ayrum/`);
    await tap();
  } else {
    await marker.click();
  }
  await expect(page).toHaveURL(new RegExp(`${href}$`));
});

test('a finger tap near a dot selects it; a mouse picks the marker under the pointer', async ({ page }, testInfo) => {
  await page.goto(`${base}pokr-ayrum/`);
  const map = page.locator('#map');
  await map.locator('.place-map-figure').scrollIntoViewIfNeeded();
  const dots = await map.locator('.pm-marker').evaluateAll((markers) => markers.map((marker) => {
    const box = marker.querySelector('.pm-dot')!.getBoundingClientRect();
    const hit = marker.querySelector('.pm-hit')!.getBoundingClientRect();
    return { id: (marker as SVGElement).dataset.place!, x: box.left + box.width / 2, y: box.top + box.height / 2, reach: hit.width / 2 };
  }));
  // A dot with no neighbour within 60px, so a point just outside its own hit circle is still nearest to it.
  const inView = (dot: { x: number; y: number }) => dot.x > 30 && dot.y > 30 && dot.x < page.viewportSize()!.width - 50 && dot.y < page.viewportSize()!.height - 30;
  const lone = dots.filter(inView).find((dot) => dots.every((other) => other === dot || Math.hypot(other.x - dot.x, other.y - dot.y) > 60));
  test.skip(!lone, 'every dot has a close neighbour in this content');
  const row = map.locator(`#place-${lone!.id}`);
  if (testInfo.project.name === 'mobile-360') {
    // Just past the dot's own hit circle, so only the nearest-dot rule (24px) can select it.
    const offset = lone!.reach + 3;
    test.skip(offset > 22, 'the hit circle already reaches the nearest-dot distance');
    // Chromium snaps a real tap to a nearby target by itself (Safari doesn't), so send the touch click directly.
    await page.evaluate(([x, y]) => {
      document.elementFromPoint(x, y)!.dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1, pointerType: 'touch' }));
    }, [lone!.x + offset, lone!.y]);
    await expect(row).toHaveAttribute('data-active', '');
  } else {
    // Outside the dot's hit area a mouse click selects nothing.
    await page.mouse.click(lone!.x + 40, lone!.y);
    await expect(row).not.toHaveAttribute('data-active', '');
  }
});

test('on a phone the map stays at the top of the screen while the list scrolls, and rows and markers find each other', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-360', 'only phones pin the map');
  await page.goto(`${base}pokr-ayrum/`);
  const map = page.locator('#map');
  const figure = map.locator('.place-map-figure');
  const frame = map.locator('.place-map-scroll');
  // A place that leads to its row (a marker of one project opens the project instead, tested above).
  const id = await map.locator('.pm-marker:not([data-direct])').evaluateAll((markers) =>
    markers.map((marker) => (marker as SVGElement).dataset.place!).find((place) => document.querySelector(`.place-map-list > li[data-place="${place}"]`)));
  const row = map.locator(`.place-map-list > li[data-place="${id}"]`);
  const marker = map.locator(`.pm-marker[data-place="${id}"]`);
  const dot = () => marker.locator('.pm-dot').evaluate((element) => {
    const box = element.getBoundingClientRect();
    const around = element.closest('.place-map-scroll')!.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2, left: around.left, right: around.right, top: around.top, bottom: around.bottom };
  });

  // The strip leaves more than half of the screen to the list.
  const strip = (await figure.boundingBox())!;
  expect(strip.height).toBeGreaterThanOrEqual(200);
  expect(strip.height).toBeLessThanOrEqual(page.viewportSize()!.height / 2);

  // The number that starts a row shows its marker, even after the drawing was swiped as far from it as it goes.
  await row.scrollIntoViewIfNeeded();
  const start = await dot();
  await frame.evaluate((element, [x, y]) => {
    const box = element.getBoundingClientRect();
    element.scrollTo({ left: x < box.left + box.width / 2 ? element.scrollWidth : 0, top: y < box.top + box.height / 2 ? element.scrollHeight : 0, behavior: 'instant' });
  }, [start.x, start.y]);
  await row.locator('[data-locate]').tap();
  await expect(marker).toHaveAttribute('data-active', '');
  await expect(row).toHaveAttribute('data-active', '');
  await expect.poll(async () => {
    const at = await dot();
    return at.x > at.left + 20 && at.x < at.right - 20 && at.y > at.top + 20 && at.y < at.bottom - 20;
  }).toBe(true);

  // Scrolled on, the drawing stays at the top and the first row goes under it.
  const scrolled = await figure.evaluate((element) => {
    const top = Math.min(scrollY + element.getBoundingClientRect().top + 160, document.documentElement.scrollHeight - innerHeight);
    scrollTo({ top, behavior: 'instant' });
    return scrollY > top - 161;
  });
  test.skip(!scrolled, 'the page is too short to scroll past the map');
  await expect.poll(async () => (await figure.boundingBox())!.y).toBe(0);
  expect((await map.locator('.place-map-list > li').first().boundingBox())!.y).toBeLessThan(strip.height);

  // A tap on the marker brings its row back, right under the drawing. (Chromium snaps a real tap to a nearby
  // target, so send the touch click directly, as above.)
  const at = await dot();
  await page.evaluate(([x, y]) => {
    document.elementFromPoint(x, y)!.dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1, pointerType: 'touch' }));
  }, [at.x, at.y]);
  await expect(row).toHaveAttribute('data-active', '');
  await expect.poll(async () => (await row.boundingBox())!.y).toBeGreaterThanOrEqual(strip.height);
  await expect(row).toBeInViewport({ ratio: 1 });
  expect((await figure.boundingBox())!.y).toBe(0);
});
