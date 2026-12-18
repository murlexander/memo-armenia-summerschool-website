import assert from 'node:assert/strict';
import test from 'node:test';
import type { HastNode } from 'satteri';
import { langNodes, langOfFile, markLangTree } from './prose-lang.ts';

const text = (value: string): HastNode => ({ type: 'text', value });
const element = (tagName: string, children: HastNode[], properties: Record<string, unknown> = {}): HastNode =>
  ({ type: 'element', tagName, properties, children } as unknown as HastNode);
const span = (lang: string, value: string): HastNode => element('span', [text(value)], { lang });

test('text in the page\'s own script stays as one text node', () => {
  assert.deepEqual(langNodes('Кусок рубероида', 'ru'), [text('Кусок рубероида')]);
  assert.deepEqual(langNodes('Green Camp 2026', 'ru'), [text('Green Camp 2026')]);
});

test('a run in another script becomes a span with its language, while spaces stay beside it', () => {
  assert.deepEqual(langNodes('Слово «կարել» значит', 'ru'), [
    text('Слово'),
    span('hy', ' «կարել»'),
    text(' значит'),
  ]);
  assert.deepEqual(langNodes('Слово «կարել» значит', 'hy'), [
    span('ru', 'Слово'),
    text(' «կարել»'),
    span('ru', ' значит'),
  ]);
});

test('the tree marks prose text and leaves code and existing language marks alone', () => {
  const tree = element('root', [
    element('p', [text('Слово «կարել» и '), element('code', [text('տուն')]), text('.')]),
    element('span', [text('Кто-то')], { lang: 'ru' }),
  ]);
  assert.deepEqual(markLangTree(tree, 'ru'), element('root', [
    element('p', [
      text('Слово'),
      span('hy', ' «կարել»'),
      text(' и '),
      element('code', [text('տուն')]),
      text('.'),
    ]),
    element('span', [text('Кто-то')], { lang: 'ru' }),
  ]));
});

test('the page language comes from the content file name', () => {
  assert.equal(langOfFile(new URL('file:///content/pages/pokr-ayrum/ru.mdx')), 'ru');
  assert.equal(langOfFile(new URL('file:///content/pages/pokr-ayrum/en.mdx')), 'en');
  assert.equal(langOfFile(new URL('file:///content/pages/pokr-ayrum/hy.mdx')), 'hy');
  assert.equal(langOfFile(new URL('file:///content/notes/other.mdx')), undefined);
  assert.equal(langOfFile(undefined), undefined);
});
