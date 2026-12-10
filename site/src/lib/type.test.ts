// The type system lives in one token block near the top of global.css: two families, a scale of sizes, three weights,
// line heights and letter-spacings. These checks keep every rule on it: a size or weight written in place further
// down, or in a component, would drift from the scale without anyone seeing where.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '');
const css = withoutComments(readFileSync(new URL('../styles/global.css', import.meta.url), 'utf8'));
const components = readdirSync(new URL('../', import.meta.url), { recursive: true }).map(String).filter((name) => name.endsWith('.astro'))
  .map((file) => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const styles = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(([, body]) => body).join('\n')
      + [...source.matchAll(/\sstyle="([^"]*)"/g)].map(([, body]) => `[style]{${body}}`).join('\n');
    return { file, source, styles: withoutComments(styles) };
  });

/** The token family each property takes its value from. */
const families: Record<string, string> = {
  'font-family': '--font-',
  'font-size': '--text-',
  'font-weight': '--weight-',
  'line-height': '--leading-',
  'letter-spacing': '--tracking-',
};
/**
 * What stands outside the scale on purpose, each with a comment where it is written: the quotation mark a voice
 * draws, sized and cropped to its sheet, and the numbers on the map's markers, in the drawing's own units.
 */
const exceptions = new Set([
  '.voice::before | font-size: 2.4em',
  '.voice::before | line-height: .6',
  '.voice:lang(en)::before | font-size: 3.2em',
  '.pm-marker text | font-size: 13px',
]);

/** Every type declaration that is not a token of its own family, as `selector | property: value`. */
function offScale(styles: string): string[] {
  const found: string[] = [];
  // The innermost blocks: a selector and its declarations. Blocks that only wrap others (@media) hold no declarations.
  for (const [, before, body] of styles.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const selector = before.trim().replace(/\s+/g, ' ');
    for (const [, property, raw] of body.matchAll(/(?<![\w-])(font-family|font-size|font-weight|line-height|letter-spacing|font-style|font)\s*:\s*([^;]+)/g)) {
      const value = raw.trim();
      const family = families[property];
      // `font: inherit` on a button takes the page's type; a calc may shift a token (the gap inside the place name).
      const onScale = value === 'inherit' || (family !== undefined && new RegExp(`^(?:var\\(${family}[\\w-]+\\)|calc\\(var\\(${family}[\\w-]+\\) [+-] [\\d.]+em\\))$`).test(value));
      const entry = `${selector} | ${property}: ${value}`;
      if (!onScale && !exceptions.has(entry)) found.push(entry);
    }
  }
  return found;
}

test('every rule in global.css takes its type from the tokens', () => {
  assert.deepEqual(offScale(css), [], 'use a --text-, --weight-, --leading-, --tracking- or --font- token from the type block');
});

test('components take their type from the tokens too', () => {
  const found = components.flatMap(({ file, styles }) => offScale(styles).map((entry) => `${file}: ${entry}`));
  assert.deepEqual(found, [], 'use a type token from global.css');
});

test('every type token is defined once in the type block and used by a rule', () => {
  const defined = [...css.matchAll(/(--(?:font|text|weight|leading|tracking)-[\w-]+)\s*:/g)].map(([, name]) => name);
  const names = [...new Set(defined)];
  assert.ok(names.length > 0);
  const everything = css + components.map(({ styles }) => styles).join('\n');
  const unused = names.filter((name) => !everything.includes(`var(${name})`));
  assert.deepEqual(unused, [], 'type tokens no rule uses');
  const unknown = [...new Set([...everything.matchAll(/var\((--(?:font|text|weight|leading|tracking)-[\w-]+)\)/g)].map(([, name]) => name))].filter((name) => !names.includes(name));
  assert.deepEqual(unknown, [], 'type tokens a rule uses but the type block does not define');
});

test('the two families are assembled in Base.astro, and the reading serif is fetched early only for long text', () => {
  const layout = components.find(({ file }) => file === 'layouts/Base.astro')!.source;
  for (const family of ['Site Sans', 'Site Serif']) {
    assert.ok(css.includes(`"${family}"`), `${family} in the type block`);
    assert.ok(layout.includes(`'${family}'`), `${family} in Base.astro`);
  }
  const preloads = [...layout.matchAll(/^.*<link rel="preload"[^>]*as="font".*$/gm)].map(([line]) => line.trim());
  assert.equal(preloads.length, 2);
  assert.ok(preloads.some((line) => line.startsWith('<link') && line.includes("href={lang === 'ru' ? cyrillic : latin}")), 'Cyrillic sans preloaded in Russian, Latin otherwise (Armenian pages need it for spaces and punctuation, and preloading it gave the earlier LCP)');
  assert.ok(preloads.some((line) => line.startsWith('{longText && readingFonts.map') && line.includes('href={font}')), 'the serif only with long text');
});
