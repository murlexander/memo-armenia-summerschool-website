import assert from 'node:assert/strict';
import test from 'node:test';
import { bindShortWords, repeatsLabel } from './typography.ts';

test('short words stay with the following word', () => {
  assert.equal(
    bindShortWords('Музей потерянного и найденного в деревне на севере Армении и ее окрестностях.'),
    'Музей потерянного и найденного в деревне на севере Армении и ее окрестностях.',
  );
});

test('longer words and the last word are left alone', () => {
  assert.equal(bindShortWords('Арт-лаборатория в деревне'), 'Арт-лаборатория в деревне');
  assert.equal(bindShortWords('туман и'), 'туман и');
});

test('a story that only repeats the label counts as a repeat', () => {
  assert.equal(repeatsLabel('Молоток', 'Молоток'), true);
  assert.equal(repeatsLabel('Защитные очки и перчатка', 'Защитные очки и перчатка.'), true);
  assert.equal(repeatsLabel('Ёлка', 'елка'), true);
  assert.equal(repeatsLabel('Кусок рубероида', 'Кусок рубероида, найденный у дома'), false);
  assert.equal(repeatsLabel('Молоток', null), false);
});
