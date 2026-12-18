// Language of parts (WCAG 3.1.2): a title, label, name or prose text written in another script than the page's is marked with
// its language, so a screen reader reads Armenian letters with an Armenian voice on a Russian page, and Cyrillic with
// a Russian one on an Armenian or English page. Digits, punctuation and spaces carry no language of their own and join
// a neighbouring run; so does Latin, except on an English page, where it is the page's own script and keeps a foreign
// word from pulling the English around it into its language. Pure, so the unit tests run in plain Node.

import type { Lang } from './ui.ts';

export interface LangRun {
  text: string;
  /** Set only on a run whose language differs from the page's. */
  lang?: Lang;
}

type Script = Lang;

const scriptOf = (char: string, pageLang: Lang): Script | null =>
  /\p{Script=Armenian}/u.test(char) ? 'hy'
  : /\p{Script=Cyrillic}/u.test(char) ? 'ru'
  : pageLang === 'en' && /\p{Script=Latin}/u.test(char) ? 'en'
  : null;

// Between two scripts, what stands before the last space stays with the text before it: closing punctuation
// («կարել»,) and a number («проекта 3»). The last space and the brackets or quotes that open go with the text after it.
const lastSpace = /\s+\S*$/u;

/**
 * Splits `text` into runs by script and gives each run written in a language other than `pageLang` that language.
 * A string with nothing foreign comes back as one run without a language.
 */
export function langRuns(text: string, pageLang: Lang): LangRun[] {
  // Runs of one script each, with the neutral characters that follow them held apart until the next script shows.
  const runs: { text: string; script: Script }[] = [];
  let pending = '';
  for (const char of text) {
    const script = scriptOf(char, pageLang);
    if (script === null) {
      pending += char;
      continue;
    }
    const last = runs.at(-1);
    if (!last) {
      runs.push({ text: pending + char, script });
    } else if (last.script === script) {
      last.text += pending + char;
    } else {
      const cut = lastSpace.exec(pending)?.index ?? 0;
      last.text += pending.slice(0, cut);
      runs.push({ text: pending.slice(cut) + char, script });
    }
    pending = '';
  }
  if (runs.length === 0) return [{ text }];
  runs.at(-1)!.text += pending;

  // Neighbouring runs that end up with the same marking (the page's own script and nothing) merge back into one.
  const marked: LangRun[] = [];
  for (const run of runs) {
    const lang = run.script === pageLang ? undefined : run.script;
    const last = marked.at(-1);
    if (last && last.lang === lang) last.text += run.text;
    else marked.push(lang ? { text: run.text, lang } : { text: run.text });
  }
  return marked;
}
