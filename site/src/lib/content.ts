// Content queries with the publication gate applied. Pages read content only through here.
import { getCollection, getEntry, render, type CollectionEntry } from 'astro:content';
import { isPreview } from './build-env.ts';
import { filterOptions, type FilterKey } from './catalogue-filter.ts';
import { objectStatus, type ObjectStatus } from './issues.ts';
import { contentsOf, storyBlocks, type ContentsItem, type StoryBlock } from './longread.ts';
import { unquoteStatement } from './quotes.ts';
import { mediumLabels, shiftLabels } from './media-kinds.ts';
import { translatedText } from './translation.ts';
import { defaultLang, langs, uiFor, type Lang } from './ui.ts';

export type Project = CollectionEntry<'projects'>;
export type MuseumObject = CollectionEntry<'objects'>;

export const preview = isPreview();

/** Normal builds show only published content; preview builds show everything. */
const visible = (entry: { data: { published: boolean } }) => preview || entry.data.published;

export async function getSite() {
  const entry = await getEntry('site', 'site');
  if (!entry) throw new Error('site.yaml is missing from the content directory');
  return entry.data;
}

export async function getProjects(): Promise<Project[]> {
  const projects = await getCollection('projects', visible);
  const place = (project: Project) => project.data.order ?? Infinity;
  return projects.sort((a, b) => place(a) - place(b) || a.data.id.localeCompare(b.data.id));
}

export type ObjectEntry = {
  object: MuseumObject;
  project: Project;
  /** Preview only: other projects that list the same object. */
  claimedBy: Project[];
};

/** Visible objects whose project is visible too, in ID order. Objects no project has taken yet are left out. */
export async function getObjects(): Promise<ObjectEntry[]> {
  const projects = new Map((await getProjects()).map((project) => [project.data.id, project]));
  const objects = await getCollection('objects', visible);
  return objects
    .flatMap((object) => {
      const { projectId, alsoClaimedBy } = object.data;
      const project = projectId ? projects.get(projectId) : undefined;
      if (!project) return [];
      const claimedBy = alsoClaimedBy.flatMap((id) => projects.get(id) ?? []);
      return [{ object, project, claimedBy }];
    })
    .sort((a, b) => a.object.data.id.localeCompare(b.object.data.id));
}

/** A project's objects: the ones it owns, then (preview only) the ones it shares with another project. */
export function objectsOfProject(entries: ObjectEntry[], projectId: string) {
  return {
    owned: entries.filter(({ object }) => object.data.projectId === projectId),
    claimed: entries.filter(({ claimedBy }) => claimedBy.some((project) => project.data.id === projectId)),
  };
}

/** Whether a project's one object is settled (see objectStatus in issues.ts). */
export function projectObjectStatus(project: Project, owned: ObjectEntry[], claimed: ObjectEntry[]): ObjectStatus {
  return objectStatus(project.data.objectStatus, owned.map(({ object }) => object.data), claimed.length);
}

/**
 * Every project whose one object is settled, with that object, in project order. A page that shows objects on its
 * own (the longread's margins, the ways on after it) takes them only from here.
 */
export async function getSettledObjects(): Promise<{ project: Project; object: MuseumObject }[]> {
  const projects = await getProjects();
  const objects = await getObjects();
  return projects.flatMap((project) => {
    const { owned, claimed } = objectsOfProject(objects, project.data.id);
    return projectObjectStatus(project, owned, claimed) === 'certain' && owned[0] ? [{ project, object: owned[0].object }] : [];
  });
}

const baseUrl = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;

/** Base- and language-aware internal URL; `path` is site-relative ("found/", "found/slug/"). Russian lives at the root. */
export function href(path = '', lang: Lang = defaultLang): string {
  return baseUrl + (lang === defaultLang ? '' : `${lang}/`) + path.replace(/^\/+/, '');
}

export const projectHref = (slug: string, lang: Lang = defaultLang) => href(`found/${slug}/`, lang);

/** A studio's name in `lang`; null until a project of that studio has one in its translation. */
async function translatedStudio(projects: Project[], studio: string, lang: Lang): Promise<string | null> {
  if (lang === defaultLang) return studio;
  for (const project of projects.filter(({ data }) => data.studio === studio)) {
    const own = (await getEntry('projectTranslations', `${project.data.id}/${lang}`))?.data.studio;
    if (own) return own;
  }
  return null;
}

/** A studio's filter value in `lang`, falling back to its Russian name. */
export async function studioValue(studio: string, lang: Lang = defaultLang, projects?: Project[]): Promise<string> {
  return (await translatedStudio(projects ?? await getProjects(), studio, lang)) ?? studio;
}

/** FOUND showing one studio's projects; the query carries the studio's name in the page's language. */
export async function studioHref(studio: string, lang: Lang = defaultLang): Promise<string> {
  return href(`found/?studio=${encodeURIComponent(await studioValue(studio, lang))}`, lang);
}

/** The public address of a page of this site, for share cards and share links; `pathname` is as href() returns it. */
export const absoluteUrl = (pathname: string): string => new URL(pathname, import.meta.env.SITE).href;

/** The page's language and its site-relative path without the language prefix. */
export function pageLocation(url: URL): { lang: Lang; path: string } {
  const rest = url.pathname.startsWith(baseUrl) ? url.pathname.slice(baseUrl.length) : url.pathname.replace(/^\/+/, '');
  const [first, ...tail] = rest.split('/');
  const lang = langs.find((code) => code !== defaultLang && code === first);
  return lang ? { lang, path: tail.join('/') } : { lang: defaultLang, path: rest };
}
export const objectAnchor = (id: string) => `object-${id}`;

// Localized content. Russian is the source; English and Armenian take their text from translation
// files and return null for anything not written yet, which pages render as a visible placeholder.

/** Names that have a settled form outside Russian, used until a site translation says otherwise. */
const siteDefaults: Record<Exclude<Lang, 'ru'>, { title: string; place: string; partners: Record<string, string> }> = {
  en: { title: 'Lost & Found Pokr Ayrum', place: 'POKR AYRUM', partners: { 'Человек в истории': 'Person in History' } },
  hy: { title: 'Lost & Found Փոքր Այրում', place: 'ՓՈՔՐ ԱՅՐՈՒՄ', partners: { 'Человек в истории': 'Person in History' } },
};

export async function getLocalSite(lang: Lang) {
  const site = await getSite();
  if (lang === defaultLang) return site;
  const translation = (await getEntry('siteTranslations', lang))?.data;
  const defaults = siteDefaults[lang];
  const home: { lead: string | null; keywords?: string[] | null } = {
    lead: translation?.home?.lead ?? null,
    keywords: site.home.keywords ? translation?.home?.keywords ?? null : undefined,
  };
  return {
    title: translation?.title ?? defaults.title,
    menu: {
      lost: translation?.menu?.lost ?? site.menu.lost,
      found: translation?.menu?.found ?? site.menu.found,
      place: translation?.menu?.place ?? defaults.place,
    },
    home,
    footer: {
      text: translation?.footer?.text ?? null,
      partners: site.footer.partners.map((partner, index) => ({
        ...partner,
        name: translation?.footer?.partners?.[index] ?? defaults.partners[partner.name] ?? partner.name,
      })),
      instagram: site.footer.instagram,
    },
  };
}

export type LocalSite = Awaited<ReturnType<typeof getLocalSite>>;

/** A project's texts in one language. Missing translations and fields the index marks uncertain are null. */
export async function localizeProject(project: Project, lang: Lang) {
  const text = await translateProject(project, lang);
  const uncertain = new Set(project.data.uncertain);
  return {
    ...text,
    title: uncertain.has('title') ? null : text.title,
    team: uncertain.has('team') ? text.team.map(() => null) : text.team,
    materials: uncertain.has('materials') ? null : text.materials,
    history: uncertain.has('history') ? null : text.history,
    fromAuthor: uncertain.has('fromAuthor') ? null : text.fromAuthor && unquoteStatement(text.fromAuthor),
  };
}

type ProjectText = {
  title: string | null;
  studio: string | null | undefined;
  team: (string | null)[];
  materials: string | null;
  history: string | null;
  fromAuthor: string | null;
  media: { alt: string | null; caption: string; nightAlt: string | null }[];
};

async function translateProject(project: Project, lang: Lang): Promise<ProjectText> {
  const { data } = project;
  if (lang === defaultLang) {
    return {
      title: data.title,
      studio: data.studio,
      team: data.team,
      materials: data.materials,
      history: data.history,
      fromAuthor: data.fromAuthor,
      media: data.media.map((item) => ({
        alt: item.type === 'image' ? item.alt : item.title,
        caption: item.type === 'image' ? item.caption : '',
        nightAlt: item.type === 'image' && item.night ? item.night.alt : null,
      })),
    };
  }
  const t = (await getEntry('projectTranslations', `${data.id}/${lang}`))?.data;
  return {
    title: t?.title ?? null,
    studio: data.studio ? t?.studio ?? null : undefined,
    team: t?.team ?? data.team.map(() => null),
    materials: translatedText(t?.materials, data.materials),
    history: translatedText(t?.history, data.history),
    fromAuthor: translatedText(t?.fromAuthor, data.fromAuthor),
    media: data.media.map((item, index) => ({
      alt: t?.media?.[index]?.alt ?? null,
      caption: item.type === 'image' && item.caption ? t?.media?.[index]?.caption ?? '' : '',
      nightAlt: item.type === 'image' && item.night ? t?.media?.[index]?.nightAlt ?? null : null,
    })),
  };
}

/** null: not translated yet. */
export function localizeObject(object: MuseumObject, lang: Lang): { label: string | null; alt: string | null } {
  const { label, alt } = object.data;
  if (lang === defaultLang) return { label, alt };
  const own = object.data.translations[lang];
  return { label: own?.label ?? null, alt: own?.alt ?? null };
}

export async function getLongreadFor(lang: Lang) {
  const page = await getEntry('pages', lang === defaultLang ? 'pokr-ayrum' : `pokr-ayrum/${lang}`);
  return page && visible(page) ? page : undefined;
}

type LongreadStructure = { blocks: StoryBlock[]; contents: ContentsItem[] };

const longreadStructures = new Map<Lang, Promise<LongreadStructure | undefined>>();

/**
 * The longread's contents and the story each <StoryProjects> block stands under (longread.ts), in one language;
 * undefined when this build shows no longread in it. If the source's headings can't be matched to the page, the
 * preview build fails; the public one keeps the chapters and drops the links between stories and projects.
 */
export function getLongreadStructure(lang: Lang): Promise<LongreadStructure | undefined> {
  let structure = longreadStructures.get(lang);
  if (!structure) {
    structure = (async () => {
      const page = await getLongreadFor(lang);
      if (!page) return undefined;
      const { headings } = await render(page);
      try {
        const blocks = storyBlocks(page.body ?? '', headings);
        return { blocks, contents: contentsOf(headings, blocks) };
      } catch (error) {
        if (preview) throw error;
        console.warn(`${error instanceof Error ? error.message : error}: the ${lang} longread builds without story links`);
        return { blocks: [], contents: contentsOf(headings, []) };
      }
    })();
    longreadStructures.set(lang, structure);
  }
  return structure;
}

/** Project pages for one language: every project with its objects (outside the preview, only those with objects). */
export async function projectPages() {
  const projects = await getProjects();
  const objects = await getObjects();
  return projects
    .map((project) => ({ slug: project.data.slug, props: { project, ...objectsOfProject(objects, project.data.id) } }))
    // Outside the preview, a project without objects has no page (check-content fails published ones).
    .filter(({ props }) => props.owned.length > 0 || preview);
}

type FilterGroup = {
  key: FilterKey;
  label: string;
  options: { value: string; label: string; alias?: string }[];
};

/**
 * The FOUND filter groups for the listed projects: studio, medium and shift, each with only the values that occur
 * and only when it has at least two (in English and Armenian, studios only once all their names are translated).
 * Studio values are the studio names in the page's language, with the Russian name kept as an alias; medium values
 * are keys and shift values numbers, matching the catalogue entries' data attributes.
 */
export async function catalogueFilterGroups(projects: Project[], lang: Lang): Promise<FilterGroup[]> {
  const ui = uiFor(lang);
  const options = filterOptions(projects.map(({ data }) => data));
  const studioOptions = await Promise.all(options.studio.map(async (studio) => {
    const label = await translatedStudio(projects, studio, lang);
    return { value: label ?? studio, label, alias: label && label !== studio ? studio : undefined };
  }));
  const groups: { key: FilterKey; label: string; options: { value: string; label: string | null; alias?: string }[] }[] = [
    { key: 'studio', label: ui.filterStudio, options: studioOptions },
    { key: 'medium', label: ui.filterMedium, options: options.medium.map((medium) => ({ value: medium, label: mediumLabels[medium][lang] })) },
    { key: 'shift', label: ui.filterShift, options: options.shift.map((shift) => ({ value: String(shift), label: shiftLabels[lang](shift) })) },
  ];
  // A studio row of identical placeholders cannot be used; it waits until every studio name is translated.
  return groups.filter((group): group is FilterGroup => group.options.length > 0 && group.options.every((option) => option.label !== null));
}
