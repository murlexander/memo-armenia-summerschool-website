// The longread quotes the people of the place, and each quotation is a block of its own: a voice. The text keeps
// writing them as Markdown allows, a line naming the speaker and a `>` quotation under it:
//
//   **Наири**, беженка из Баку:
//
//   > “Я купила здесь дом…”.
//
// At build time every quotation of the page becomes <figure class="voice">, and a speaker line right above it moves
// inside as its <figcaption>, so the name stands with the words it belongs to. The quotation marks around the whole
// quotation go, as they do around «От автора» (quotes.ts): the block draws one mark of its own. A quotation that
// follows a paragraph of the author's text (no speaker line) gets the block without a caption.
//
// The functions work on plain HTML trees (hast) and know nothing of Astro, so the unit tests run in plain Node;
// `voices` at the end is the plugin astro.config.ts gives the Markdown processor.
import type { SatteriProcessorOptions } from '@astrojs/markdown-satteri';
import { statementEdits } from './quotes.ts';

export type HastText = { type: 'text'; value: string };
export type HastElement = { type: 'element'; tagName: string; properties?: Record<string, unknown> | null; children: HastNode[] };
export type HastNode = HastText | HastElement | { type: string };

/** A speaker line is a name and a few words about the person, never a sentence of the essay. */
export const SPEAKER_MAX = 140;
/** What ends a speaker line: a colon, or the Armenian mark that does a colon's work. */
const lineEnd = /[:․]$/;

const isText = (node: HastNode | undefined): node is HastText => node?.type === 'text';
const isElement = (node: HastNode | undefined, tagName?: string): node is HastElement =>
  node?.type === 'element' && (!tagName || (node as HastElement).tagName === tagName);
const isBlank = (node: HastNode | undefined) => isText(node) && node.value.trim() === '';
const element = (tagName: string, className: string, children: HastNode[]): HastElement => ({ type: 'element', tagName, properties: { className: [className] }, children });

function textOf(node: HastNode): string {
  if (isText(node)) return node.value;
  return isElement(node) ? node.children.map(textOf).join('') : '';
}

/** Only elements and text, all the way down: a tree that can be copied and edited as plain data. */
function isPlain(node: HastNode): boolean {
  return isText(node) || (isElement(node) && node.children.every(isPlain));
}

/** A plain copy of a tree of elements and text, whatever objects the processor handed over. */
function plainCopy(node: HastNode): HastNode {
  if (isText(node)) return { type: 'text', value: node.value };
  const { tagName, properties, children } = node as HastElement;
  return { type: 'element', tagName, properties: { ...properties }, children: children.map(plainCopy) };
}

/**
 * The caption a speaker line gives: the name in <strong> and, after it, what the line says about the person.
 * A speaker line is a short paragraph that starts with the name in bold, holds nothing but text and ends with a
 * colon, which the caption drops. A name is what the bold text says up to its first comma, so a line set in bold
 * as a whole («**Гагик, бывший инженер:**») reads like the others. Anything else is not a speaker line.
 */
export function speakerCaption(paragraph: HastNode | undefined): HastElement | undefined {
  if (!isElement(paragraph, 'p')) return undefined;
  const children = paragraph.children.filter((child, index, all) => !(isBlank(child) && (index === 0 || index === all.length - 1)));
  const lead = children[0];
  if (!isElement(lead, 'strong')) return undefined;
  if (!children.every((child) => isText(child) || (isElement(child, 'strong') && child.children.every(isText)))) return undefined;
  const text = children.map(textOf).join('').replace(/\s+/g, ' ').trim();
  if (!lineEnd.test(text) || text.length > SPEAKER_MAX) return undefined;
  const line = text.slice(0, -1).trimEnd();
  const bold = textOf(lead).replace(/\s+/g, ' ').trim().replace(lineEnd, '').trimEnd();
  const name = (bold.includes(',') ? bold.slice(0, bold.indexOf(',')) : bold).trimEnd();
  if (!name || !line.startsWith(name)) return undefined;
  const about = line.slice(name.length);
  return element('figcaption', 'voice-speaker', [
    { type: 'element', tagName: 'strong', properties: {}, children: [{ type: 'text', value: name }] },
    ...(about ? [element('span', 'voice-about', [{ type: 'text', value: about }])] : []),
  ]);
}

/**
 * A copy of the quotation without the quotation marks around the whole of it (statementEdits in quotes.ts decides
 * which marks those are; quotations inside the text keep theirs). A quotation holding anything but elements and
 * text comes back as it is.
 */
export function unquoted(blockquote: HastElement): HastElement {
  if (!isPlain(blockquote)) return blockquote;
  const copy = plainCopy(blockquote) as HastElement;
  const texts: HastText[] = [];
  const collect = (node: HastNode) => {
    if (isText(node)) texts.push(node);
    else if (isElement(node)) node.children.forEach(collect);
  };
  collect(copy);
  const { remove, fullStop } = statementEdits(texts.map((text) => text.value).join(''));
  if (remove.length === 0) return copy;
  let offset = 0;
  for (const text of texts) {
    const end = offset + text.value.length;
    const here = remove.filter((position) => position >= offset && position < end).map((position) => position - offset);
    offset = end;
    text.value = here.reduceRight((value, position) => value.slice(0, position) + value.slice(position + 1), text.value);
  }
  if (fullStop) {
    const last = texts.findLast((text) => text.value.trim() !== '');
    if (last) {
      const trimmed = last.value.trimEnd();
      last.value = `${trimmed}.${last.value.slice(trimmed.length)}`;
    }
  }
  return copy;
}

/**
 * The block a quotation becomes, given what stands right above it: <figure class="voice"> holding the speaker's
 * caption, when the element above is a speaker line (`captioned`: that line now lives in the block and leaves the
 * text), and the quotation without its outer marks.
 */
export function voiceBlock(blockquote: HastElement, above: HastNode | undefined): { block: HastElement; captioned: boolean } {
  const caption = speakerCaption(above);
  return { block: element('figure', 'voice', [...(caption ? [caption] : []), unquoted(blockquote)]), captioned: Boolean(caption) };
}

type Plugin = NonNullable<SatteriProcessorOptions['hastPlugins']>[number];

/** The plugin: every quotation that stands in the text itself (not one inside another block) becomes a voice. */
export const voices: Plugin = {
  name: 'longread-voices',
  element: {
    filter: ['blockquote'],
    visit(node, ctx) {
      const parent = ctx.parent(node);
      const index = ctx.indexOf(node);
      if (parent?.type !== 'root' || index === undefined) return;
      let at = index - 1;
      while (at >= 0 && isBlank(parent.children[at] as HastNode)) at -= 1;
      const above = parent.children[at];
      const { block, captioned } = voiceBlock(node as HastElement, above as HastNode | undefined);
      if (captioned) ctx.removeNode(above);
      ctx.replaceNode(node, block as Parameters<typeof ctx.replaceNode>[1]);
    },
  },
};
