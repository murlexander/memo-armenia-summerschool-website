// The longread's structure, read from its MDX source and the headings Astro rendered from it: which heading each
// <StoryProjects> block stands under (a project page links back to that story), the page's list of contents, and
// plural forms for its counts. Pure (no astro:content), so the unit tests run in plain Node.

/** A heading as `render(entry).headings` lists it; `slug` is the id Astro gave it. */
export type Heading = { depth: number; slug: string; text: string };

export type StoryBlock = {
  /** The project IDs the block names, in its order. */
  ids: string[];
  /** The nearest h3 or h2 above the block: the story the projects grew from. */
  heading?: Heading;
  /** The h2 chapter the block is in. */
  chapter?: Heading;
};

const storyTag = /<StoryProjects\b[^>]*?\bids=(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\})/g;
const headingLine = /^ {0,3}(#{1,6})[ \t]+\S/;
const fenceLine = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Every <StoryProjects ids="…"> block of the MDX body with the heading above it. The body's `#` headings are
 * matched to `headings` in order, so the slugs are exactly the page's ids; if the two lists disagree (a heading
 * the source writes another way), this throws instead of linking to the wrong place.
 */
export function storyBlocks(body: string, headings: Heading[]): StoryBlock[] {
  const blocks: StoryBlock[] = [];
  let next = 0;
  let heading: Heading | undefined;
  let chapter: Heading | undefined;
  let fence: string | undefined;
  for (const line of body.split(/\r?\n/)) {
    const fenced = fenceLine.exec(line)?.[1];
    if (fence) {
      if (fenced && fenced[0] === fence[0] && fenced.length >= fence.length) fence = undefined;
      continue;
    }
    if (fenced) {
      fence = fenced;
      continue;
    }
    const depth = headingLine.exec(line)?.[1].length;
    if (depth) {
      const rendered = headings[next];
      if (!rendered || rendered.depth !== depth) throw new Error(`longread: heading ${next + 1} of the source ("${line.trim()}") does not match the rendered headings`);
      next += 1;
      if (depth === 2) chapter = rendered;
      if (depth === 2 || depth === 3) heading = rendered;
      if (depth === 1) heading = chapter = undefined;
      continue;
    }
    for (const match of line.matchAll(storyTag)) {
      const ids = (match[1] ?? match[2] ?? match[3] ?? '').split(/\s+/).filter(Boolean);
      if (ids.length > 0) blocks.push({ ids, heading, chapter });
    }
  }
  if (next !== headings.length) throw new Error(`longread: the source has ${next} headings, the rendered page ${headings.length}`);
  // A tag split over several lines would still render its strip but link nothing back; say so instead.
  const tags = body.replace(/^(`{3,}|~{3,})[\s\S]*?^\1/gm, '').match(/<StoryProjects\b/g)?.length ?? 0;
  if (tags !== blocks.length) throw new Error(`longread: ${tags} <StoryProjects> tags but ${blocks.length} read; keep each tag on one line`);
  return blocks;
}

/** The story a project grew from: the heading above the first block that names it. */
export function storyOf(blocks: StoryBlock[], projectId: string): Heading | undefined {
  return blocks.find((block) => block.ids.includes(projectId))?.heading;
}

/**
 * The IDs among `ids` that no <StoryProjects> block names, in their order: the projects the longread's margins
 * may show, since a story's own projects already stand in its strip.
 */
export function outsideStories(ids: string[], blocks: StoryBlock[]): string[] {
  const named = new Set(blocks.flatMap((block) => block.ids));
  return ids.filter((id) => !named.has(id));
}

export type ContentsItem = Heading & { children: Heading[] };

/**
 * The list of contents: every h2 chapter. A chapter that tells stories (it holds a <StoryProjects> block) lists
 * its h3 topics too; other chapters, such as the one naming studios and the team, stay one line.
 */
export function contentsOf(headings: Heading[], blocks: StoryBlock[]): ContentsItem[] {
  const withStories = new Set(blocks.flatMap((block) => (block.chapter ? [block.chapter.slug] : [])));
  const items: ContentsItem[] = [];
  for (const heading of headings) {
    if (heading.depth === 2) items.push({ ...heading, children: [] });
    else if (heading.depth === 3 && items.length > 0 && withStories.has(items[items.length - 1].slug)) items[items.length - 1].children.push(heading);
  }
  return items;
}

/**
 * Up to `count` project IDs spread over the stories: the first of each block, then the second of each, and so on,
 * skipping IDs `usable` refuses. Always the same pick for the same text.
 */
export function pickAcrossStories(blocks: StoryBlock[], count: number, usable: (id: string) => boolean): string[] {
  const picked: string[] = [];
  const longest = Math.max(0, ...blocks.map((block) => block.ids.length));
  for (let position = 0; position < longest && picked.length < count; position += 1) {
    for (const block of blocks) {
      const id = block.ids[position];
      if (id && picked.length < count && !picked.includes(id) && usable(id)) picked.push(id);
    }
  }
  return picked;
}

/**
 * A counted phrase in the language's plural form. `forms` are separated by "|" in the order one | few | many
 * (Russian) or one | other (English, Armenian); {n} is the number: «Ещё {n} проект|Ещё {n} проекта|Ещё {n} проектов».
 */
export function counted(lang: string, forms: string, n: number): string {
  const options = forms.split('|');
  const category = new Intl.PluralRules(lang).select(n);
  const index = options.length >= 3
    ? (category === 'one' ? 0 : category === 'few' ? 1 : 2)
    : (category === 'one' ? 0 : options.length - 1);
  return options[index].replaceAll('{n}', String(n));
}
