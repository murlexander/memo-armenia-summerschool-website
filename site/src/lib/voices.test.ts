import assert from 'node:assert/strict';
import test from 'node:test';
import { speakerCaption, unquoted, voiceBlock, type HastElement, type HastNode } from './voices.ts';

const text = (value: string): HastNode => ({ type: 'text', value });
const el = (tagName: string, ...children: HastNode[]): HastElement => ({ type: 'element', tagName, properties: {}, children });
const textOf = (node: HastNode): string => ('value' in node ? String(node.value) : 'children' in node ? (node.children as HastNode[]).map(textOf).join('') : '');
const quote = (...paragraphs: string[]) => el('blockquote', text('\n'), ...paragraphs.flatMap((paragraph) => [el('p', text(paragraph)), text('\n')]));

test('a speaker line becomes a caption: the name, then what the line says about the person, without the colon', () => {
  const caption = speakerCaption(el('p', el('strong', text('Наири')), text(', беженка из Баку:')));
  assert.equal(caption?.tagName, 'figcaption');
  assert.deepEqual(caption?.children.map(textOf), ['Наири', ', беженка из Баку']);
  assert.deepEqual((caption?.children[1] as HastElement).properties, { className: ['voice-about'] });
  // The colon may stand inside the bold name or after it.
  assert.deepEqual(speakerCaption(el('p', el('strong', text('Наири:'))))?.children.map(textOf), ['Наири']);
  assert.deepEqual(speakerCaption(el('p', el('strong', text('Наири')), text(':')))?.children.map(textOf), ['Наири']);
  // A line set in bold as a whole: the name is what stands before its first comma.
  assert.deepEqual(speakerCaption(el('p', el('strong', text('Гагик, бывший инженер завода:'))))?.children.map(textOf), ['Гагик', ', бывший инженер завода']);
});

test('a paragraph of the essay is not a speaker line', () => {
  const name = el('strong', text('Агас'));
  assert.equal(speakerCaption(el('p', text('Другой фермер, '), name, text(' — воплощение предприимчивости:'))), undefined, 'the name does not start it');
  assert.equal(speakerCaption(el('p', name, text(' много лет работал на заводе.'))), undefined, 'no colon at the end');
  assert.equal(speakerCaption(el('p', name, text(`, ${'очень '.repeat(30)}длинная строка:`))), undefined, 'too long for a name and a few words');
  assert.equal(speakerCaption(el('p', name, text(', см. '), el('a', text('ссылку')), text(':'))), undefined, 'more than text in it');
  assert.equal(speakerCaption(el('h3', name, text(':'))), undefined);
  assert.equal(speakerCaption(undefined), undefined);
});

test('the marks around the whole quotation go, across its paragraphs and inline elements', () => {
  assert.equal(textOf(unquoted(quote('“Я сказала: «Не останусь», и ушла”.'))), '\nЯ сказала: «Не останусь», и ушла.\n');
  assert.equal(textOf(unquoted(quote('“Первый абзац.', 'Второй абзац”.'))), '\nПервый абзац.\nВторой абзац.\n');
  assert.equal(textOf(unquoted(quote('“Жили в городе». Будем жить в деревне».”'))), '\nЖили в городе». Будем жить в деревне».\n');
  // An opening mark that never closes goes alone; a quotation that ends without a full stop gets one.
  assert.equal(textOf(unquoted(quote('“Ну и продолжаем жить'))), '\nНу и продолжаем жить\n');
  assert.equal(textOf(unquoted(quote('“У нас было хозяйство”'))), '\nУ нас было хозяйство.\n');
  assert.equal(textOf(unquoted(quote('“Почему бы не сварить варенье?”'))), '\nПочему бы не сварить варенье?\n');
  const inline = el('blockquote', el('p', text('“Слово '), el('em', text('важное')), text(' и конец”')));
  assert.equal(textOf(unquoted(inline)), 'Слово важное и конец.');
  assert.equal(textOf(inline), '“Слово важное и конец”', 'the quotation given is left as it was');
});

test('a quotation without marks, or holding more than text, stays as written', () => {
  assert.equal(textOf(unquoted(quote('Не было воды для орошения.'))), '\nНе было воды для орошения.\n');
  const withComponent = el('blockquote', el('p', text('“Текст”')), { type: 'mdxJsxFlowElement' });
  assert.equal(unquoted(withComponent), withComponent);
});

test('a quotation becomes a voice, and takes the speaker line above it as its caption', () => {
  const line = el('p', el('strong', text('Спартак')), text(', фермер из села Чочкан:'));
  const named = voiceBlock(quote('“Он всегда читал”.'), line);
  assert.equal(named.captioned, true);
  assert.deepEqual(named.block.properties, { className: ['voice'] });
  assert.deepEqual(named.block.children.map((child) => (child as HastElement).tagName), ['figcaption', 'blockquote']);
  assert.equal(textOf(named.block), 'Спартак, фермер из села Чочкан\nОн всегда читал.\n');

  const plain = voiceBlock(quote('“Я сам из Чочкана”.'), el('p', text('Самвел рассказал нам о саде.')));
  assert.equal(plain.captioned, false);
  assert.deepEqual(plain.block.children.map((child) => (child as HastElement).tagName), ['blockquote']);
});
