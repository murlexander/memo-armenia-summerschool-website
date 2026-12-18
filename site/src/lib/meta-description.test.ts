import assert from 'node:assert/strict';
import test from 'node:test';
import { firstParagraph, firstSentence, longreadDescription, projectDescription } from './meta-description.ts';

test('the first sentence keeps its closing mark and drops Markdown syntax', () => {
  assert.equal(firstSentence('Это **вымышленный** текст для проверки вёрстки. Здесь будет история.'), 'Это вымышленный текст для проверки вёрстки.');
  assert.equal(firstSentence('Текст с [ссылкой](https://example.org/) и «цитатой!» Дальше.'), 'Текст с ссылкой и «цитатой!»');
  assert.equal(firstSentence('Երկրորդ նախադասություն։ Այս մասին։'), 'Երկրորդ նախադասություն։');
});

test('abbreviations, initials and decimals do not end a sentence', () => {
  assert.equal(firstSentence('Он родился в 1980 г. в деревне. Потом учился.'), 'Он родился в 1980 г. в деревне.');
  assert.equal(firstSentence('А. С. Пушкин писал об этом. Дальше текст.'), 'А. С. Пушкин писал об этом.');
  assert.equal(firstSentence('Высота 1.5 метра. Это много.'), 'Высота 1.5 метра.');
  assert.equal(firstSentence('Без точки в конце'), 'Без точки в конце');
});

test('the first longread paragraph skips frontmatter, imports, headings and components', () => {
  const mdx = `---\ntitle: "Покр Айрум"\n---\nimport photo from './media/01.jpg';\n\n## История историй\n\nУченый приезжает на новое место. Он пишет дневник.\n\nВторой абзац.\n`;
  assert.equal(firstParagraph(mdx), 'Ученый приезжает на новое место. Он пишет дневник.');
  assert.equal(longreadDescription(undefined, mdx, 'Заголовок'), 'Ученый приезжает на новое место.');
  assert.equal(longreadDescription('Своё описание.', mdx, 'Заголовок'), 'Своё описание.');
});

test('a longread with no own description falls back to the site title, not the home text', () => {
  assert.equal(longreadDescription(undefined, '<Figure src={photo} alt="..." />\n', 'Заголовок'), 'Заголовок');
});

test('a project description is the first sentence of its history', () => {
  assert.equal(projectDescription('Вымышленная история проекта. Второй абзац.', 'Старое'), 'Вымышленная история проекта.');
  assert.equal(projectDescription(null, 'Старое'), 'Старое');
});
