import { marked } from 'marked';
import { hastToHtml, htmlToHast } from 'satteri';
import { markLangTree } from './prose-lang.ts';
import type { Lang } from './ui.ts';

export function markdown(source: string, lang: Lang): string {
  const html = marked.parse(source, { async: false, gfm: true, breaks: false });
  return hastToHtml(markLangTree(htmlToHast(html, { fragment: true }), lang));
}
