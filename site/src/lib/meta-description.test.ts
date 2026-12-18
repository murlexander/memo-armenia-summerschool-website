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

test('direct speech, an ellipsis and an abbreviation go on into the same sentence when the next word is lowercase', () => {
  assert.equal(firstSentence('«Где ты?» — спросила бабушка. Потом ушла.'), '«Где ты?» — спросила бабушка.');
  assert.equal(firstSentence('Он ждал... и ждал. Потом ушёл.'), 'Он ждал... и ждал.');
  assert.equal(firstSentence('Высота 30 см. Потом выше.'), 'Высота 30 см.');
  assert.equal(firstSentence('Ему было 5. Потом 6.'), 'Ему было 5.');
  assert.equal(firstSentence('Его учил проф. Иванов. Потом другие.'), 'Его учил проф. Иванов.');
});

test('a description is the first paragraph only, capped at a word, and an Armenian plain colon ends a sentence', () => {
  assert.equal(firstSentence('Без точки\n\nВторой абзац.'), 'Без точки');
  const long = firstSentence(`${'слово '.repeat(60)}конец.`);
  assert.ok(long.length <= 200 && long.endsWith('слово…'), long);
  assert.equal(firstSentence('Առաջին նախադասություն: Երկրորդը:'), 'Առաջին նախադասություն:');
});

test('the first paragraph skips MDX comments, multi-line imports and components, and keeps a paragraph that starts with a tag', () => {
  const mdx = `import {\n  a,\n  b,\n} from './x.ts';\n{/* note\n   for the team */}\n<Figure\n  src={a}\n  alt="x"\n/>\n<StoryProjects ids={['p1']}>\n  <Inner />\n  Текст внутри.\n</StoryProjects>\n\n<span lang="hy">Տուն</span> значит дом. Дальше.\n`;
  assert.equal(firstSentence(firstParagraph(mdx)), 'Տուն значит дом.');
});
