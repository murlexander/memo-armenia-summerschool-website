import assert from 'node:assert/strict';
import test from 'node:test';
import { contentsOf, counted, pickAcrossStories, storyBlocks, storyOf, type Heading } from './longread.ts';

const body = `
## Как мы работали

Вступление без проектов.

## Что мы узнали

### Первая история

Абзац.

<StoryProjects ids="p001 p002" />

Ещё абзац той же истории.

<StoryProjects ids='p003' />

### Вторая история

<PhotoSlot layout="left" hint="Пример" />

\`\`\`md
## Заголовок внутри примера кода не считается
<StoryProjects ids="p999" />
\`\`\`

<StoryProjects ids={"p004 p001"} />

## Команда

### Студия

Текст без проектов.
`;

const headings: Heading[] = [
  { depth: 2, slug: 'как-мы-работали', text: 'Как мы работали' },
  { depth: 2, slug: 'что-мы-узнали', text: 'Что мы узнали' },
  { depth: 3, slug: 'первая-история', text: 'Первая история' },
  { depth: 3, slug: 'вторая-история', text: 'Вторая история' },
  { depth: 2, slug: 'команда', text: 'Команда' },
  { depth: 3, slug: 'студия', text: 'Студия' },
];

test('each StoryProjects block stands under the nearest heading above it', () => {
  const blocks = storyBlocks(body, headings);
  assert.deepEqual(blocks.map((block) => [block.ids, block.heading?.slug, block.chapter?.slug]), [
    [['p001', 'p002'], 'первая-история', 'что-мы-узнали'],
    [['p003'], 'первая-история', 'что-мы-узнали'],
    [['p004', 'p001'], 'вторая-история', 'что-мы-узнали'],
  ]);
});

test('a project links back to the first story that names it, and to none when no block does', () => {
  const blocks = storyBlocks(body, headings);
  assert.deepEqual(storyOf(blocks, 'p001'), headings[2]);
  assert.deepEqual(storyOf(blocks, 'p004'), headings[3]);
  assert.equal(storyOf(blocks, 'p777'), undefined);
  assert.equal(storyOf(blocks, 'p999'), undefined);
});

test('a block right under a chapter heading belongs to the chapter; before any heading it has none', () => {
  const blocks = storyBlocks('<StoryProjects ids="p001" />\n\n## Глава\n\n<StoryProjects ids="p002" />\n', [{ depth: 2, slug: 'глава', text: 'Глава' }]);
  assert.equal(blocks[0].heading, undefined);
  assert.equal(blocks[1].heading?.slug, 'глава');
  assert.equal(blocks[1].chapter?.slug, 'глава');
});

test('headings that do not match the rendered page fail instead of linking to the wrong place', () => {
  assert.throws(() => storyBlocks('## Один\n\n### Два\n', [{ depth: 2, slug: 'один', text: 'Один' }]), /headings/);
  assert.throws(() => storyBlocks('<StoryProjects\n  ids="p001" />\n', []), /one line/);
  assert.throws(() => storyBlocks('### Один\n', [{ depth: 2, slug: 'один', text: 'Один' }]), /does not match/);
  assert.throws(() => storyBlocks('Текст\n', [{ depth: 2, slug: 'один', text: 'Один' }]), /headings/);
});

test('the contents list every chapter, and the topics only of chapters that tell stories', () => {
  const items = contentsOf(headings, storyBlocks(body, headings));
  assert.deepEqual(items.map((item) => [item.slug, item.children.map((child) => child.slug)]), [
    ['как-мы-работали', []],
    ['что-мы-узнали', ['первая-история', 'вторая-история']],
    ['команда', []],
  ]);
});

test('the pick across stories takes one project from each before a second from any', () => {
  const blocks = storyBlocks(body, headings);
  assert.deepEqual(pickAcrossStories(blocks, 5, () => true), ['p001', 'p003', 'p004', 'p002']);
  assert.deepEqual(pickAcrossStories(blocks, 2, () => true), ['p001', 'p003']);
  assert.deepEqual(pickAcrossStories(blocks, 5, (id) => id !== 'p001'), ['p003', 'p004', 'p002']);
  assert.deepEqual(pickAcrossStories([], 5, () => true), []);
});

test('counted phrases take the plural form of their language', () => {
  const ru = 'Ещё {n} проект|Ещё {n} проекта|Ещё {n} проектов';
  assert.equal(counted('ru', ru, 1), 'Ещё 1 проект');
  assert.equal(counted('ru', ru, 2), 'Ещё 2 проекта');
  assert.equal(counted('ru', ru, 5), 'Ещё 5 проектов');
  assert.equal(counted('ru', ru, 11), 'Ещё 11 проектов');
  assert.equal(counted('ru', ru, 21), 'Ещё 21 проект');
  assert.equal(counted('ru', ru, 38), 'Ещё 38 проектов');
  assert.equal(counted('en', '{n} more project|{n} more projects', 1), '1 more project');
  assert.equal(counted('en', '{n} more projects', 3), '3 more projects');
  assert.equal(counted('hy', 'Եվս {n} նախագիծ', 4), 'Եվս 4 նախագիծ');
});
