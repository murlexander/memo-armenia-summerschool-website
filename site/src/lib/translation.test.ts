import assert from 'node:assert/strict';
import test from 'node:test';
import { translatedText } from './translation.ts';

test('a translated field shows the translation when written', () => {
  assert.equal(translatedText('Fictional example text.', 'Вымышленный пример текста.'), 'Fictional example text.');
  assert.equal(translatedText('', 'Вымышленный пример текста.'), '');
});

test('a missing translation of a filled source field stays null, so the page shows a placeholder', () => {
  assert.equal(translatedText(undefined, 'Вымышленный пример текста.'), null);
});

test('an empty source field needs no translation and no placeholder', () => {
  assert.equal(translatedText(undefined, ''), '');
  assert.equal(translatedText(undefined, '   \n '), '');
});

test('a translation written for an empty source field is still shown', () => {
  assert.equal(translatedText('English text.', ''), 'English text.');
});
