import { expect, test, type Locator, type Page } from '@playwright/test';

// The quality bar's 48px targets, measured as a finger meets them: how far from the target's centre a point still
// reaches it (elementFromPoint), so a hit area grown past the visible box counts, and one covered by something else
// doesn't. A grown hit area must not reach over another link or button. The map's markers are the one exception
// (the map picks the nearest marker for a finger) and are not measured here.
const base = '/memo-armenia-summerschool-website/';
const longread = `${base}pokr-ayrum/`;
const railed = (page: Page) => (page.viewportSize()?.width ?? 0) >= 960;

type Hit = { name: string; top: number; width: number; height: number; overlaps: string[] };

const hitAreas = (targets: Locator) => targets.evaluateAll((elements) => {
  const others = [...document.querySelectorAll<HTMLElement>('a[href], button, summary, input')]
    .filter((other) => other.getClientRects().length > 0 && !other.closest('svg') && getComputedStyle(other).visibility !== 'hidden');
  return elements.filter((element) => element.getClientRects().length > 0).map((element) => {
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const reaches = (px: number, py: number) => {
      const hit = document.elementFromPoint(px, py);
      return hit !== null && (hit === element || element.contains(hit));
    };
    const reach = (dx: number, dy: number) => {
      let steps = 0;
      while (steps < 120 && reaches(x + dx * (steps + 1), y + dy * (steps + 1))) steps += 1;
      return steps;
    };
    const area = { left: x - reach(-1, 0), right: x + reach(1, 0), top: y - reach(0, -1), bottom: y + reach(0, 1) };
    const overlaps = others
      .filter((other) => other !== element && !other.contains(element) && !element.contains(other))
      .filter((other) => {
        const rect = other.getBoundingClientRect();
        return rect.left < area.right - 0.5 && rect.right > area.left + 0.5 && rect.top < area.bottom - 0.5 && rect.bottom > area.top + 0.5;
      })
      .map((other) => other.textContent?.trim() || other.getAttribute('aria-label') || other.tagName);
    const name = element.textContent?.trim() || element.getAttribute('aria-label') || element.tagName;
    return { name, top: area.top, width: area.right - area.left + 1, height: area.bottom - area.top + 1, overlaps };
  });
});

const expectTargets = (hits: Hit[], { width = 48 } = {}) => {
  expect(hits.length).toBeGreaterThan(0);
  for (const hit of hits) {
    expect(hit.height, `${hit.name}: height`).toBeGreaterThanOrEqual(48);
    expect(hit.width, `${hit.name}: width`).toBeGreaterThanOrEqual(width);
    expect(hit.overlaps, `${hit.name}: reaches over`).toEqual([]);
  }
};

test('the contents links are 48px targets, in the margin and in the list above the text', async ({ page }) => {
  await page.goto(longread);
  if (railed(page)) {
    // Some way into the text, so the margin's share links are in view too.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 3));
    const links = page.locator('.longread-rail .toc-list a');
    for (const link of await links.all()) {
      await link.evaluate((element) => element.scrollIntoView({ block: 'nearest' }));
      expectTargets(await hitAreas(link));
    }
  } else {
    await page.locator('.longread-toc summary').click();
    const links = page.locator('.longread-toc .toc-list a');
    await links.first().scrollIntoViewIfNeeded();
    expectTargets(await hitAreas(links));
  }
});

test('the share links are 48px targets, in the margin and after the text', async ({ page }) => {
  await page.goto(longread);
  if (railed(page)) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 3));
    await expect(page.locator('.longread-rail [data-share-instagram]')).toBeVisible();
    expectTargets(await hitAreas(page.locator('.longread-rail').locator('.share-pill:visible, .share-network:visible')));
  }
  const row = page.locator('.longread-end .share-row');
  await row.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expect(row.locator('[data-share-instagram]')).toBeVisible();
  expectTargets(await hitAreas(row.locator('.share-pill:visible, .share-network:visible')));
});

test('a narrow margin sets the share links in two rows of 48px targets', async ({ page }) => {
  test.skip(!railed(page), 'the contents stand beside the text from 960px');
  for (const width of [960, 1180, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(longread);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 3));
    const marks = page.locator('.longread-rail .share-network:visible');
    await expect(marks).toHaveCount(5);
    expectTargets(await hitAreas(marks));
    const rows = new Set(await marks.evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().top))));
    expect(rows.size, `${width}px`).toBe(width === 1280 ? 1 : 2);
  }
});

for (const [name, path] of [['home', base], ['ПОКР АЙРУМ', longread]]) {
  test(`the map's OpenStreetMap credit on ${name} is a 48px-high target`, async ({ page }) => {
    await page.goto(path);
    const credit = page.locator('#map').locator('.place-map-credit a:visible, .place-map-credit-phone a:visible');
    await expect(credit).toHaveCount(1);
    await credit.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const [hit] = await hitAreas(credit);
    expectTargets([hit]);
    // Its target never reaches up over the drawing: on it, no higher than the credit's own label; under it (a phone's
    // strip), no higher than the drawing's edge.
    const ceiling = await credit.evaluate((element) => {
      const label = element.closest('.place-map-credit');
      return label ? label.getBoundingClientRect().top : document.querySelector('#map .place-map-figure')!.getBoundingClientRect().bottom;
    });
    // The probe steps a whole pixel at a time, so its edge can land up to a pixel off the label's fractional one.
    expect(hit.top).toBeGreaterThanOrEqual(ceiling - 1);
    // At the end of the page, the credit's target stays clear of what follows the map.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    if (await credit.evaluate((element) => { const box = element.getBoundingClientRect(); return box.bottom > 0 && box.top < innerHeight; })) {
      expectTargets(await hitAreas(credit), { width: 0 });
    }
  });
}

test('the small map’s credit on a project page is a 48px-high target', async ({ page }) => {
  await page.goto(`${base}found/primer-proekta-1/`);
  const credit = page.locator('.place-map-credit-inline a');
  await credit.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  expectTargets(await hitAreas(credit));
});

test('the studio link on a project page is a 48px-high target', async ({ page }) => {
  await page.goto(`${base}found/primer-proekta-1/`);
  const studio = page.locator('.project-facts dd > a');
  await expect(studio).toHaveCount(1);
  await studio.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  expectTargets(await hitAreas(studio));
});
