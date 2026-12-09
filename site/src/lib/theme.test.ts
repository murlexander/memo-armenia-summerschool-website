// The day and night themes live in two token blocks at the top of global.css. These checks keep them whole:
// a colour written in place further down, or a new colour token without a night value, would show only at night.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../styles/global.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const layout = readFileSync(new URL('../layouts/Base.astro', import.meta.url), 'utf8');

/** The `{ … }` block that opens at or after `from`, and where it ends. */
function blockAt(source: string, from: number): { body: string; end: number } {
  const open = source.indexOf('{', from);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}' && (depth -= 1) === 0) return { body: source.slice(open + 1, index), end: index + 1 };
  }
  throw new Error('unclosed block');
}
const tokensOf = (body: string) => new Map([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));

const dayBlock = blockAt(css, css.indexOf(':root'));
const nightMedia = blockAt(css, css.indexOf('@media (prefers-color-scheme: dark)'));
const day = tokensOf(dayBlock.body);
const night = tokensOf(blockAt(nightMedia.body, nightMedia.body.indexOf(':root')).body);
const colour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color|color-mix|light-dark)\(/i;
// A named colour as a value (`color: white`), not part of a word such as white-space.
const namedColour = /:\s*[^;{}]*(?<![\w-])(?:white|black|red|green|blue|gr[ae]y|silver|yellow|orange|purple|pink|brown|navy|maroon)(?![\w-])/i;
// Over a photo or the full-screen veil nothing follows the theme.
const sameByNight = (name: string) => name.startsWith('--photo-') || name === '--veil-button';

test('the night block comes right after the day tokens and follows the system setting', () => {
  assert.match(dayBlock.body, /color-scheme:\s*light dark;/);
  assert.equal(css.slice(dayBlock.end, css.indexOf('@media (prefers-color-scheme: dark)')).trim(), '');
  assert.ok(night.size > 0);
});

test('rules never write a colour in place', () => {
  const rules = css.slice(nightMedia.end).replace(/#000\b/g, ''); // #000 in a mask gradient is not a colour on screen
  const found = rules.split('\n').filter((line) => colour.test(line) || namedColour.test(line)).map((line) => line.trim().slice(0, 100));
  assert.deepEqual(found, [], 'use a token from :root, and give it a night value');
});

test('components never write a colour in place either', () => {
  const found: string[] = [];
  for (const file of readdirSync(new URL('../', import.meta.url), { recursive: true }).map(String).filter((name) => name.endsWith('.astro'))) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const styles = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(([, body]) => body).join('\n')
      + [...source.matchAll(/\sstyle="([^"]*)"/g)].map(([, body]) => `x{${body}}`).join('\n');
    const lines = styles.replace(/\/\*[\s\S]*?\*\//g, '').replace(/#000\b/g, '').split('\n');
    for (const line of lines) if (colour.test(line) || namedColour.test(line)) found.push(`${file}: ${line.trim().slice(0, 90)}`);
  }
  assert.deepEqual(found, [], 'use a token from global.css :root, and give it a night value');
});

test('every colour token has a night value, and night overrides nothing unknown', () => {
  const missing = [...day].filter(([name, value]) => colour.test(value) && !sameByNight(name) && !night.has(name)).map(([name]) => name);
  assert.deepEqual(missing, [], 'colour tokens without a night value');
  assert.deepEqual([...night.keys()].filter((name) => !day.has(name)), [], 'night tokens the day block does not define');
  assert.deepEqual([...night.keys()].filter(sameByNight), [], 'tokens that must not change at night');
});

test("the browser's bars take each theme's paper", () => {
  for (const [scheme, tokens] of [['light', day], ['dark', night]] as const) {
    const tag = layout.match(new RegExp(`<meta name="theme-color" media="\\(prefers-color-scheme: ${scheme}\\)" content="([^"]+)"`));
    assert.equal(tag?.[1], tokens.get('--paper'), scheme);
  }
});

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

test('text and focus rings keep WCAG AA contrast on every surface, by day and by night', () => {
  for (const [scheme, tokens] of [['day', day], ['night', new Map([...day, ...night])]] as const) {
    const of = (name: string) => tokens.get(name)!;
    for (const surface of ['--paper', '--paper-light', '--footer-band']) {
      for (const text of ['--ink', '--muted']) assert.ok(contrast(of(text), of(surface)) >= 4.5, `${scheme}: ${text} on ${surface}`);
      assert.ok(contrast(of('--lichen'), of(surface)) >= 3, `${scheme}: focus ring on ${surface}`);
    }
    // Pressed chips, the current language and the map's tip swap ink and paper.
    assert.ok(contrast(of('--paper'), of('--ink')) >= 4.5, `${scheme}: paper on ink`);
    assert.ok(contrast(of('--clay'), of('--paper')) >= 3, `${scheme}: clay line on paper`);
    // The quotation mark of a voice in the longread: a large clay glyph on the lighter sheet.
    assert.ok(contrast(of('--clay'), of('--paper-light')) >= 3, `${scheme}: clay mark on the raised paper`);
  }
  // A project marker's number stands on clay, and clay is also a text colour: both stay AA by day and by night.
  for (const [scheme, colours] of [['day', day], ['night', night]] as const) {
    assert.ok(contrast(colours.get('--paper-light')!, colours.get('--clay')!) >= 4.5, `${scheme}: marker number on clay`);
    assert.ok(contrast(colours.get('--clay')!, colours.get('--paper')!) >= 4.5, `${scheme}: clay text on paper`);
  }
});
