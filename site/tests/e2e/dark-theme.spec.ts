import { expect, test, type Page } from '@playwright/test';

const base = '/memo-armenia-summerschool-website/';

/** WCAG relative luminance of a computed `rgb(…)` colour. */
function luminance(rgb: string): number {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map((value) => Number(value) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
const hexOf = (rgb: string) => `#${(rgb.match(/\d+/g) ?? []).slice(0, 3).map((value) => Number(value).toString(16).padStart(2, '0')).join('')}`;

async function pageColours(page: Page) {
  return page.evaluate(() => {
    const style = (selector: string) => { const element = document.querySelector(selector); return element ? getComputedStyle(element) : null; };
    return {
      paper: getComputedStyle(document.body).backgroundColor,
      ink: getComputedStyle(document.body).color,
      muted: style('.title-amp')?.color ?? null,
      footer: style('.site-footer')?.backgroundColor ?? null,
      footerText: style('.site-footer')?.color ?? null,
      current: { background: style('.lang-switch a[aria-current]')?.backgroundColor ?? null, text: style('.lang-switch a[aria-current]')?.color ?? null },
      grainBlend: getComputedStyle(document.querySelector('.background-grain')!, '::before').mixBlendMode,
      themeColor: [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find((meta) => matchMedia(meta.media).matches)?.content ?? null,
    };
  });
}

test.describe('with a dark system setting', () => {
  test.use({ colorScheme: 'dark' });

  test('every kind of page turns to dark paper and light ink, with readable contrast', async ({ page }) => {
    await page.goto(`${base}found/`);
    const project = await page.locator('.catalogue a').first().getAttribute('href');
    for (const path of [base, `${base}found/`, project!, `${base}pokr-ayrum/`, `${base}en/`, `${base}no-such-page/`]) {
      await page.goto(path);
      const colours = await pageColours(page);
      expect(luminance(colours.paper), `${path}: paper is dark`).toBeLessThan(0.05);
      expect(contrast(colours.ink, colours.paper), `${path}: text`).toBeGreaterThanOrEqual(7);
      expect(contrast(colours.muted!, colours.paper), `${path}: muted text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours.footerText!, colours.footer!), `${path}: footer`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours.current.text!, colours.current.background!), `${path}: current language`).toBeGreaterThanOrEqual(4.5);
      // Multiply would leave no grain on a dark page.
      expect(colours.grainBlend, path).toBe('screen');
      // The browser's own bars take the page's colour.
      expect(colours.themeColor, path).toBe(hexOf(colours.paper));
    }
  });

  test('a pressed filter and the focus ring stay visible', async ({ page }) => {
    await page.goto(`${base}found/`);
    const chip = page.locator('.filter-chip[aria-pressed="true"]').first();
    test.skip(!(await chip.count()), 'no filter in this content');
    const [background, text, paper] = await chip.evaluate((element) => [getComputedStyle(element).backgroundColor, getComputedStyle(element).color, getComputedStyle(document.body).backgroundColor]);
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(background, paper)).toBeGreaterThanOrEqual(3);
    await chip.focus();
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineColor);
    expect(contrast(ring, paper)).toBeGreaterThanOrEqual(3);
  });

  test('the full-screen photo keeps a light close button with dark text', async ({ page }) => {
    await page.goto(`${base}found/`);
    let opened = false;
    for (const path of await page.locator('.catalogue a').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).pathname))) {
      await page.goto(path);
      if (await page.locator('a.zoomable').count()) { opened = true; break; }
    }
    test.skip(!opened, 'no photo that opens full screen in this content');
    await page.locator('a.zoomable').first().click({ force: true });
    const close = page.locator('dialog.lightbox[open] .lightbox-close');
    await expect(close).toBeVisible();
    const [background, text, veil] = await close.evaluate((element) => [getComputedStyle(element).backgroundColor, getComputedStyle(element).color, getComputedStyle(element.closest('dialog')!).backgroundColor]);
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(background, veil)).toBeGreaterThanOrEqual(3);
  });
});

test('with a light system setting the page stays light paper', async ({ page }) => {
  await page.goto(base);
  const colours = await pageColours(page);
  expect(luminance(colours.paper)).toBeGreaterThan(0.7);
  expect(colours.grainBlend).toBe('multiply');
  expect(colours.themeColor).toBe(hexOf(colours.paper));
});
