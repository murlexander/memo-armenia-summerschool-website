// What the visual audit of 2026-12-18 found and fixed: photos shown whole, rows without a lone tile, titles without a
// stranded letter, labels and captions that stay on the screen, and maps that keep a readable scale.
import { expect, test, type Page } from '@playwright/test';

import { base } from './base.ts';
const project = `${base}found/primer-proekta-1/`;
// The fixture's project with five process photos of every shape (a panorama, portraits, a square), and the one with a
// single tall process photo; both in the fixture's studio, so each lists the other below.
const rows = `${base}found/primer-proekta-4/`;
const lone = `${base}found/primer-proekta-5/`;

const revealPhotos = async (page: Page) => {
  await page.locator('.process-row').scrollIntoViewIfNeeded();
  await expect(page.locator('.process-row li[data-near="no"]')).toHaveCount(0);
};

const photosOf = (page: Page) => page.locator('.process-row img').evaluateAll((images) => images.map((image) => {
  const box = image.getBoundingClientRect();
  return {
    width: box.width,
    height: box.height,
    top: Math.round(box.top),
    own: Number(image.getAttribute('width')) / Number(image.getAttribute('height')),
    sizes: (image as HTMLImageElement).sizes,
  };
}));

test('process photos below the texts keep their own proportions, uncropped, and none is squeezed narrow', async ({ page }) => {
  await page.goto(rows);
  await expect(page.locator('.process-row')).toHaveClass(/justified/);
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await revealPhotos(page);
    await expect.poll(async () => {
      const photos = await photosOf(page);
      const list = await page.locator('.process-row').evaluate((element) => element.getBoundingClientRect().width);
      // JustifiedRows: narrower than 30% of a phone's list, or 160px on a wider page, is a last resort. It weighs
      // against the other costs, so a photo may come a few pixels short of it, never squeezed far below.
      const narrowest = (list < 700 ? list * 0.3 : 160) * 0.9;
      const shown = photos.map((photo) => `${Math.round(photo.width)}x${Math.round(photo.height)}`).join(' ');
      const fine = photos.length === 5
        && new Set(photos.map((photo) => photo.top)).size > 1
        && photos.every((photo) => Math.abs(photo.width / photo.height / photo.own - 1) < 0.02 && photo.width >= narrowest);
      return fine || shown;
    }, `${width}px: five photos in more than one row, whole, none much narrower than the narrowest allowed`).toBe(true);
  }
});

test('a lone process photo is no taller than most of a phone\'s screen, and keeps its height as the toolbar comes and goes', async ({ page }, info) => {
  test.skip(!info.project.use.isMobile, 'the cap matters on a phone, where the photo fills the width');
  await page.goto(lone);
  await revealPhotos(page);
  const photo = page.locator('.process-row img');
  await expect(photo).toHaveCount(1);
  const screen = page.viewportSize()!;
  const before = await photo.evaluate((image) => image.getBoundingClientRect().height);
  expect(before).toBeLessThanOrEqual(screen.height * 0.75 + 1);
  const { width, height, own } = (await photosOf(page))[0];
  expect(Math.abs(width / height / own - 1)).toBeLessThan(0.02);
  // Only the height changes, as when the browser's toolbar hides while scrolling.
  await page.setViewportSize({ width: screen.width, height: screen.height + 72 });
  await page.waitForTimeout(200);
  expect(await photo.evaluate((image) => image.getBoundingClientRect().height)).toBe(before);
});

test('a process photo asks for a file as wide as it is shown', async ({ page }) => {
  for (const path of [project, rows, lone]) {
    await page.goto(path);
    await revealPhotos(page);
    for (const photo of await photosOf(page)) expect(photo.sizes).toBe(`${Math.ceil(photo.width)}px`);
  }
});

test('the studio\'s other projects never leave one tile alone on the last row', async ({ page }, info) => {
  test.skip(Boolean(info.project.use.isMobile), 'phones show one row that scrolls');
  await page.goto(rows);
  const list = page.locator('.project-related-list');
  await expect(list.locator('a', { hasText: 'Пример проекта 5' })).toHaveCount(1);
  for (const count of [5, 7, 9]) {
    // As many tiles as a studio might have: copies of the one there is.
    await list.evaluate((element, wanted) => {
      while (element.children.length > 1) element.lastElementChild!.remove();
      while (element.children.length < wanted) element.append(element.firstElementChild!.cloneNode(true));
    }, count);
    for (const width of [768, 1024, 1440, 1512, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => list.evaluate((element) => {
        const tops = [...element.children].map((tile) => Math.round(tile.getBoundingClientRect().top));
        const rows = new Map<number, number>();
        for (const top of tops) rows.set(top, (rows.get(top) ?? 0) + 1);
        const counts = [...rows.values()];
        return counts.length === 1 || counts.at(-1)! > 1;
      }), `${count} tiles at ${width}px`).toBe(true);
    }
  }
});

test('a project title balances its lines and never leaves a letter alone', async ({ page }) => {
  await page.goto(project);
  const heading = page.locator('.project-head h1');
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 700 });
    for (const title of ['Unhoused/Обездомленный', 'Окно, которого нет', 'Քամու երաժշտությունը']) {
      const lines = await heading.evaluate((element, text) => {
        element.textContent = text;
        const node = element.firstChild!;
        const range = document.createRange();
        const tops = new Map<number, number>();
        for (let index = 0; index < text.length; index += 1) {
          if (text[index] === ' ') continue;
          range.setStart(node, index);
          range.setEnd(node, index + 1);
          const top = Math.round(range.getBoundingClientRect().top);
          tops.set(top, (tops.get(top) ?? 0) + 1);
        }
        return [...tops.values()];
      }, title);
      expect(Math.min(...lines), `«${title}» at ${width}px: letters per line ${lines}`).toBeGreaterThanOrEqual(4);
    }
  }
});

test('a place\'s name stays inside the part of the map frame on the screen', async ({ page }) => {
  await page.goto(`${base}pokr-ayrum/`);
  const map = page.locator('#map');
  // The marker nearest the top of the drawing, shown from its row: its name would rise above the frame.
  const id = await map.locator('.pm-marker').evaluateAll((markers) => markers
    .map((marker) => ({ id: (marker as SVGElement).dataset.place!, top: marker.querySelector('.pm-dot')!.getBoundingClientRect().top }))
    .sort((a, b) => a.top - b.top)[0].id);
  await map.locator(`.place-map-list > li[data-place="${id}"] .pm-key`).click();
  const tip = map.locator('.place-map-tip');
  await expect(tip).toBeVisible();
  await expect.poll(() => tip.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const frame = element.closest('.place-map-figure')!.getBoundingClientRect();
    const top = Math.max(frame.top, 0);
    const bottom = Math.min(frame.bottom, innerHeight);
    return box.top >= top - 0.5 && box.bottom <= bottom + 0.5 && box.left >= frame.left - 0.5 && box.right <= frame.right + 0.5;
  })).toBe(true);
});

test('an object\'s story opens above it when the screen has no room below', async ({ page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), 'the story shows for a mouse or the keyboard');
  await page.goto(base);
  await expect(page.locator('.object-field')).toHaveAttribute('data-ready', 'true');
  // The object lowest in the field, its bottom a few pixels above the screen's.
  const lowest = await page.locator('.object-card').evaluateAll((cards) => cards
    .map((card, index) => ({ index, bottom: card.getBoundingClientRect().bottom }))
    .sort((a, b) => b.bottom - a.bottom)[0].index);
  const card = page.locator('.object-card').nth(lowest);
  // A field that fits on the screen gets a shorter screen instead (its layout follows the width only).
  const bottom = await card.evaluate((element) => element.getBoundingClientRect().bottom + scrollY);
  const screen = page.viewportSize()!;
  if (bottom + 8 < screen.height) await page.setViewportSize({ width: screen.width, height: Math.round(bottom + 8) });
  else await page.evaluate((top) => scrollTo(0, top), bottom + 8 - screen.height);
  const placed = () => card.evaluate((element) => {
    const story = element.querySelector('.object-story')!.getBoundingClientRect();
    const object = element.getBoundingClientRect();
    return { onScreen: story.top >= 0 && story.bottom <= innerHeight, above: story.bottom <= object.top };
  });
  await card.hover();
  await expect.poll(placed).toEqual({ onScreen: true, above: true });
  const story = (await card.locator('.object-story').boundingBox())!;
  await page.mouse.move(story.x + story.width / 2, story.y + story.height / 2, { steps: 12 });
  await expect.poll(placed).toEqual({ onScreen: true, above: true });
  expect(await card.evaluate((el) => el.matches(':hover'))).toBe(true);
  await page.mouse.move(0, 0);
  // The keyboard: focus comes by Tab, so it shows as keyboard focus.
  await page.keyboard.press('Tab');
  await card.evaluate((element: HTMLElement) => element.focus({ preventScroll: true }));
  await expect.poll(placed).toEqual({ onScreen: true, above: true });
});

test('on a phone held sideways the map keeps a readable scale above its list', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto(`${base}pokr-ayrum/`);
  const figure = await page.locator('#map .place-map-figure').boundingBox();
  const lists = await page.locator('#map .place-map-lists').boundingBox();
  expect(figure!.width).toBeGreaterThanOrEqual(639);
  expect(lists!.y).toBeGreaterThanOrEqual(figure!.y + figure!.height);
});

test('on a wide screen the map and its list stand together', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.goto(`${base}pokr-ayrum/`);
  const figure = await page.locator('#map .place-map-figure').boundingBox();
  const lists = await page.locator('#map .place-map-lists').boundingBox();
  expect(lists!.x - (figure!.x + figure!.width)).toBeLessThanOrEqual(48.5);
});

test('a process photo that waits to load holds exactly the place it takes once loaded', async ({ page }) => {
  const boxes = () => page.locator('.process-row li').evaluateAll((items) => items.map((item) => {
    const box = item.getBoundingClientRect();
    return { x: box.left + scrollX, y: box.top + scrollY, width: box.width, height: box.height };
  }));
  let checked = 0;
  for (const path of [project, rows, lone]) {
    await page.goto(path);
    await page.waitForLoadState('load');
    // A photo already near the screen loads at once and holds no waiting place.
    if (await page.locator('.process-row li[data-near="no"]').count() === 0) continue;
    checked += 1;
    const waiting = await boxes();
    await revealPhotos(page);
    await expect.poll(async () => (await boxes()).every((box, i) => (['x', 'y', 'width', 'height'] as const)
      .every((key) => Math.abs(box[key] - waiting[i][key]) <= 1)), path).toBe(true);
  }
  expect(checked).toBeGreaterThan(0);
});
