// Meta descriptions for share cards: each page's own words, without Markdown syntax.
// Pure, so the unit tests run in plain Node.

const closers = new Set(['»', '”', '“', '"', "'", '’', ')', ']', '}']);
const sentenceEnd = /[.!?…։]/;
const abbreviations = new Set([
  'т', 'д', 'г', 'гг', 'в', 'вв', 'н', 'э', 'стр', 'см', 'им', 'проф', 'др', 'пр', 'ул', 'рис',
  'англ', 'рус', 'нем', 'фр', 'лат', 'mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'e.g', 'i.e', 'etc', 'vs', 'fig', 'no',
]);

/** Markdown and MDX syntax dropped from a text, its whitespace collapsed to single spaces. */
export function plainText(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<([A-Z]\w*)\b[^>]*>[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first sentence of a text (its Markdown syntax dropped); the whole text if it has no sentence end. */
export function firstSentence(source: string): string {
  const text = plainText(source);
  if (!text) return '';
  const cut = sentenceCut(text);
  return cut < 0 ? text : text.slice(0, cut).trim();
}

function sentenceCut(text: string): number {
  for (let i = 0; i < text.length; i += 1) {
    if (!sentenceEnd.test(text[i])) continue;
    if (text[i] === '.' && isNonTerminalDot(text, i)) continue;
    let j = i;
    while (j < text.length && sentenceEnd.test(text[j])) j += 1;
    while (j < text.length && closers.has(text[j])) j += 1;
    if (j === text.length || /\s/.test(text[j])) return j;
    i = j - 1;
  }
  return -1;
}

function isNonTerminalDot(text: string, at: number): boolean {
  if (text[at - 1] === '.' || text[at + 1] === '.') return false;
  const token = text.slice(0, at).match(/[\p{L}\p{N}]+$/u)?.[0];
  if (!token) return false;
  return token.length === 1 || abbreviations.has(token.toLowerCase());
}

/** The first prose paragraph of an MDX source, skipping frontmatter, imports, headings, components and blocks. */
export function firstParagraph(mdx: string): string {
  const body = mdx.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const paragraph: string[] = [];
  let fenced = false;
  let component: string | null = null;
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (fenced) {
      if (/^(`{3,}|~{3,})/.test(trimmed)) fenced = false;
      continue;
    }
    if (component) {
      if (new RegExp(`^</${component}>|/>$`).test(trimmed)) component = null;
      continue;
    }
    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      if (paragraph.length) break;
      fenced = true;
      continue;
    }
    if (trimmed === '') {
      if (paragraph.length) break;
      continue;
    }
    if (/^(import|export)\s/.test(trimmed)) continue;
    if (/^#{1,6}\s/.test(trimmed)) {
      if (paragraph.length) break;
      continue;
    }
    const tag = trimmed.match(/^<([A-Za-z][\w-]*)\b/)?.[1];
    if (tag || trimmed.startsWith('</')) {
      if (paragraph.length) break;
      if (tag && !/\/>\s*$/.test(trimmed) && !new RegExp(`</${tag}>\\s*$`).test(trimmed)) component = tag;
      continue;
    }
    if (/^(?:[-*+]\s|\d+[.)]\s|>|\||---|\*\*\*|___)/.test(trimmed)) {
      if (paragraph.length) break;
      continue;
    }
    paragraph.push(trimmed);
  }
  return paragraph.join(' ');
}

/** The longread's own description: its frontmatter text, else the first sentence of its essay, else the fallback. */
export function longreadDescription(own: string | undefined, body: string | undefined, fallback: string): string {
  const given = own?.trim();
  if (given) return plainText(given);
  const first = firstSentence(body ? firstParagraph(body) : '');
  return first || fallback;
}

/** A project's description: the first sentence of its history, else the fallback. */
export function projectDescription(history: string | null | undefined, fallback: string): string {
  return firstSentence(history ?? '') || fallback;
}
