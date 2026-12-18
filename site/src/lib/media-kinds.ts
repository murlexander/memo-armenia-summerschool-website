// What a project is (a film, a zine, a mosaic…), independent of the studio that made it: studios suggest a medium,
// but their members also made other things. Projects list keys from this vocabulary in `medium` (one or more);
// an unknown key fails the content checks. The order here is the order of the FOUND filter chips.
import type { Lang } from './ui.ts';

export const mediumLabels = {
  film: { ru: 'Фильм', en: 'Film', hy: 'Ֆիլմ' },
  play: { ru: 'Спектакль', en: 'Play', hy: 'Ներկայացում' },
  zine: { ru: 'Зин', en: 'Zine', hy: 'Զին' },
  mosaic: { ru: 'Мозаика', en: 'Mosaic', hy: 'Խճանկար' },
  mural: { ru: 'Роспись', en: 'Mural', hy: 'Որմնանկար' },
  lightbox: { ru: 'Лайтбокс', en: 'Light box', hy: 'Լուսատուփ' },
  installation: { ru: 'Инсталляция', en: 'Installation', hy: 'Ինստալյացիա' },
} as const satisfies Record<string, Record<Lang, string>>;

export type Medium = keyof typeof mediumLabels;
export const mediums = Object.keys(mediumLabels) as [Medium, ...Medium[]];

/** The two camp shifts (смены). */
export const shifts = [1, 2] as const;
export type Shift = (typeof shifts)[number];

export const shiftLabels: Record<Lang, (shift: Shift) => string> = {
  ru: (shift) => `${shift}-я смена`,
  en: (shift) => `Session ${shift}`,
  hy: (shift) => `${shift}-ին հերթափոխ`,
};
