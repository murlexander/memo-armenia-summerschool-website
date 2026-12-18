// Language of parts (WCAG 3.1.2) for body prose: the longread and a project's Markdown texts mark each run of
// another script than the page's with its language at build time, using the same langRuns as LangText. Code and
// text already inside a language mark stay as they are. Pure, so the unit tests run in plain Node.
import type { HastNode, HastPluginDefinition, HastPluginEntry, HastVisitorContext, PluginFactoryContext } from 'satteri';
import { langRuns, type LangRun } from './lang-runs.ts';
import { langs, type Lang } from './ui.ts';

const unmarkedTags = new Set(['code', 'pre', 'script', 'style', 'kbd', 'samp', 'var', 'textarea', 'svg', 'math']);

const isSkipped = (node: HastNode | undefined): boolean =>
  node?.type === 'element' && (unmarkedTags.has(node.tagName) || node.properties?.lang != null);

const runNode = (run: LangRun): HastNode => run.lang
  ? { type: 'element', tagName: 'span', properties: { lang: run.lang }, children: [{ type: 'text', value: run.text }] }
  : { type: 'text', value: run.text };

export function langNodes(text: string, lang: Lang): HastNode[] {
  const runs = langRuns(text, lang);
  return runs.length === 1 && !runs[0].lang ? [{ type: 'text', value: text }] : runs.map(runNode);
}

/** Marks every text node of a tree, leaving code, existing language marks and other non-prose nodes alone. */
export function markLangTree<T extends HastNode>(node: T, lang: Lang, skipped = false): T {
  if (node.type === 'text') return node;
  if (!('children' in node) || !Array.isArray(node.children)) return node;
  const skip = skipped || isSkipped(node);
  const children = node.children.flatMap((child) => {
    const hast = child as HastNode;
    if (hast.type === 'text') return skip ? [hast] : langNodes(hast.value, lang);
    return [markLangTree(hast, lang, skip)];
  });
  return { ...node, children } as T;
}

/** The language a content file is written in: its name without extension (ru.mdx, en.mdx, hy.mdx). */
export function langOfFile(fileURL: URL | undefined): Lang | undefined {
  const name = fileURL ? decodeURIComponent(fileURL.pathname.split('/').at(-1) ?? '').replace(/\.mdx?$/i, '') : '';
  return langs.find((lang) => lang === name);
}

const pluginFor = (lang: Lang): HastPluginDefinition => ({
  name: 'prose-lang',
  text(node, ctx) {
    let parent: ReturnType<HastVisitorContext['parent']> = ctx.parent(node);
    while (parent) {
      if (isSkipped(parent)) return;
      if (parent.type === 'root') break;
      parent = ctx.parent(parent);
    }
    const nodes = langNodes(node.value, lang);
    if (!nodes.some((part) => part.type === 'element')) return;
    ctx.replaceNode(node, nodes);
  },
});

/** A Markdown/MDX processor plugin that reads the page language from the document's file name. */
export const proseLang: HastPluginEntry = (ctx: PluginFactoryContext) => {
  const lang = langOfFile(ctx.fileURL);
  return lang ? pluginFor(lang) : undefined;
};
