import assert from 'node:assert/strict';
import test from 'node:test';
import { langRuns } from './lang-runs.ts';

test('text in the page\'s own script is one run without a language', () => {
  assert.deepEqual(langRuns('Кусок рубероида', 'ru'), [{ text: 'Кусок рубероида' }]);
  assert.deepEqual(langRuns('կարել', 'hy'), [{ text: 'կարել' }]);
  assert.deepEqual(langRuns('', 'ru'), [{ text: '' }]);
});

test('Latin, digits and punctuation carry no language', () => {
  assert.deepEqual(langRuns('Green Camp, 2026', 'ru'), [{ text: 'Green Camp, 2026' }]);
  assert.deepEqual(langRuns('Green Camp', 'hy'), [{ text: 'Green Camp' }]);
  assert.deepEqual(langRuns('Стрит-арт 2', 'ru'), [{ text: 'Стрит-арт 2' }]);
});

test('Armenian on a Russian or English page is marked hy', () => {
  assert.deepEqual(langRuns('կարել', 'ru'), [{ text: 'կարել', lang: 'hy' }]);
  assert.deepEqual(langRuns('կարել', 'en'), [{ text: 'կարել', lang: 'hy' }]);
});

test('Cyrillic on an Armenian or English page is marked ru', () => {
  assert.deepEqual(langRuns('Кто-то', 'hy'), [{ text: 'Кто-то', lang: 'ru' }]);
  assert.deepEqual(langRuns('Кто-то', 'en'), [{ text: 'Кто-то', lang: 'ru' }]);
});

test('a mixed title splits where the script changes, with the spaces and brackets between going to what follows', () => {
  assert.deepEqual(langRuns('ինչ որ (Кто-то)', 'ru'), [{ text: 'ինչ որ', lang: 'hy' }, { text: ' (Кто-то)' }]);
  assert.deepEqual(langRuns('ինչ որ (Кто-то)', 'hy'), [{ text: 'ինչ որ' }, { text: ' (Кто-то)', lang: 'ru' }]);
  assert.deepEqual(langRuns('ինչ որ (Кто-то)', 'en'), [{ text: 'ինչ որ', lang: 'hy' }, { text: ' (Кто-то)', lang: 'ru' }]);
});

test('closing punctuation and a number before the last space stay with the text before it', () => {
  assert.deepEqual(langRuns('Пример проекта 3 (օրինակ)', 'ru'), [{ text: 'Пример проекта 3' }, { text: ' (օրինակ)', lang: 'hy' }]);
  assert.deepEqual(langRuns('«կարել», проект', 'ru'), [{ text: '«կարել»,', lang: 'hy' }, { text: ' проект' }]);
  assert.deepEqual(langRuns('Дом (տուն) у реки', 'ru'), [{ text: 'Дом' }, { text: ' (տուն)', lang: 'hy' }, { text: ' у реки' }]);
});

test('runs of the same marking merge, so neutral text between them stays inside', () => {
  assert.deepEqual(langRuns('Green Camp կարել', 'ru'), [{ text: 'Green Camp կարել', lang: 'hy' }]);
  assert.deepEqual(langRuns('կարել 2 տուն', 'ru'), [{ text: 'կարել 2 տուն', lang: 'hy' }]);
});

test('the runs always put the string back together', () => {
  for (const text of ['ինչ որ (Кто-то)', '«կարել», проект', 'Дом (տուն) у реки', '  կարել  ', '1, 2, 3']) {
    for (const lang of ['ru', 'en', 'hy'] as const) assert.equal(langRuns(text, lang).map((run) => run.text).join(''), text);
  }
});

test('on an English page a foreign word is marked alone, not the English sentence around it', () => {
  assert.deepEqual(langRuns('The word տուն means house.', 'en'), [{ text: 'The word' }, { text: ' տուն', lang: 'hy' }, { text: ' means house.' }]);
  assert.deepEqual(langRuns('Pokr Ayrum (Покр Айрум)', 'en'), [{ text: 'Pokr Ayrum' }, { text: ' (Покр Айрум)', lang: 'ru' }]);
});
