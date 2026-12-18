// Meta descriptions for share cards: each page's own words, without Markdown syntax.
// Pure, so the unit tests run in plain Node.

/** A share card shows about this much; a longer first sentence is cut at a word and ends with an ellipsis. */
const MAX_LENGTH = 200;
const closers = new Set(['»', '”', '“', '"', "'", '’', ')', ']', '}']);
const sentenceEnd = /[.!?…։]/;
// Words shortened before a name or a number, so a capital after them does not start a new sentence.
const titles = new Set(['проф', 'ул', 'им', 'рис', 'стр', 'ст', 'mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'fig', 'no', 'vs']);

/** Markdown and MDX syntax dropped from a text, its whitespace collapsed to single spaces. */
function plainText(source: string): string {
  return source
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

/** The first sentence of a text's first paragraph (its Markdown syntax dropped), at most MAX_LENGTH characters. */
export function firstSentence(source: string): string {
  const text = plainText(source.trim().split(/\n\s*\n/)[0] ?? '');
  if (!text) return '';
  const cut = sentenceCut(text);
  return shorten(cut < 0 ? text : text.slice(0, cut).trim());
}

function shorten(text: string): string {
  if (text.length <= MAX_LENGTH) return text;
  const space = text.lastIndexOf(' ', MAX_LENGTH - 1);
  return `${text.slice(0, space > 0 ? space : MAX_LENGTH - 1).replace(/[\s,;:—–-]+$/, '')}…`;
}

// A sentence ends at its marks and closing quotes when the next word starts with a capital, a digit or an opening
// quote: «Где ты?» — спросила она. and «в 1980 г. в деревне» go on. Armenian typed with a plain colon counts too.
function sentenceCut(text: string): number {
  for (let i = 0; i < text.length; i += 1) {
    const armenianColon = text[i] === ':' && /^:\s+[\u0531-\u0556]/.test(text.slice(i, i + 3));
    if (!sentenceEnd.test(text[i]) && !armenianColon) continue;
    let j = i;
    while (j < text.length && (sentenceEnd.test(text[j]) || text[j] === ':')) j += 1;
    while (j < text.length && closers.has(text[j])) j += 1;
    if (j === text.length) return j;
    const next = text.slice(j).match(/^\s+(\S)/)?.[1];
    if (next && /[\p{Lu}\p{N}«“"(]/u.test(next) && !(text[j - 1] === '.' && shortened(text, j - 1))) return j;
    i = j - 1;
  }
  return -1;
}

/** An initial (А. С. Пушкин) or a title before a name (проф. Иванов), not the end of a sentence. */
function shortened(text: string, dot: number): boolean {
  if (text[dot - 1] === '.') return false;
  const token = text.slice(0, dot).match(/[\p{L}\p{N}]+$/u)?.[0];
  if (!token) return false;
  return /^\p{Lu}$/u.test(token) || titles.has(token.toLowerCase());
}

/** The first prose paragraph of an MDX source, skipping frontmatter, imports, comments, headings, components and blocks. */
export function firstParagraph(mdx: string): string {
  const body = mdx.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const paragraph: string[] = [];
  // What the scan is inside: a code fence, an import over several lines, an MDX comment, a component's opening tag
  // over several lines, or a component's children up to its closing tag.
  let inside: 'fence' | 'import' | 'comment' | 'opening' | 'children' | null = null;
  let component = '';
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (inside === 'fence') {
      if (/^(`{3,}|~{3,})/.test(trimmed)) inside = null;
      continue;
    }
    if (inside === 'import') {
      if (/\bfrom\s|;\s*$/.test(trimmed)) inside = null;
      continue;
    }
    if (inside === 'comment') {
      if (trimmed.includes('*/}')) inside = null;
      continue;
    }
    if (inside === 'opening') {
      if (/\/>\s*$/.test(trimmed)) inside = null;
      else if (/>\s*$/.test(trimmed)) inside = new RegExp(`</${component}>\\s*$`).test(trimmed) ? null : 'children';
      continue;
    }
    if (inside === 'children') {
      if (new RegExp(`</${component}>`).test(trimmed)) inside = null;
      continue;
    }
    const blockStart = /^(`{3,}|~{3,})/.test(trimmed) || /^#{1,6}\s/.test(trimmed) || /^(import|export)\s/.test(trimmed)
      || trimmed.startsWith('{/*') || /^<\/?[A-Z]/.test(trimmed) || /^(?:[-*+]\s|\d+[.)]\s|>|\||---|\*\*\*|___)/.test(trimmed);
    if (trimmed === '' || blockStart) {
      if (paragraph.length) break;
      if (trimmed === '') continue;
    }
    if (/^(`{3,}|~{3,})/.test(trimmed)) inside = 'fence';
    else if (/^import\s/.test(trimmed) && !/\bfrom\s|;\s*$/.test(trimmed)) inside = 'import';
    else if (trimmed.startsWith('{/*') && !trimmed.includes('*/}')) inside = 'comment';
    else if (/^<[A-Z]/.test(trimmed)) {
      component = trimmed.match(/^<([A-Z][\w.]*)/)![1];
      if (/\/>\s*$/.test(trimmed) || new RegExp(`</${component}>\\s*$`).test(trimmed)) inside = null;
      else inside = /[^/]>/.test(trimmed) ? 'children' : 'opening';
    }
    if (blockStart) continue;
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
