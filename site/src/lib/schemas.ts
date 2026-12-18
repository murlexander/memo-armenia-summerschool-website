// Content schemas, shared by content.config.ts (Astro) and scripts/check-content.ts (Node).
// The image schema is injected: Astro's image() in the site, a plain path string in the checks.
import { z } from 'astro/zod';
import { objectIssueCodes, objectStatuses, projectIssueCodes, uncertainFields } from './issues.ts';
import { mediums, shifts } from './media-kinds.ts';

const nonEmpty = z.string().trim().min(1);
const asciiId = (prefix: string) => z.string().regex(new RegExp(`^${prefix}[0-9]+$`), `must look like ${prefix}001`);

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Fields a project needs before it can be shown publicly. Checked for published projects
// by the schema, and for every project by check-content in preview mode.
export function missingProjectFields(project: {
  title: string;
  team: string[];
  materials: string;
  history: string;
}): string[] {
  const missing: string[] = [];
  if (!project.title.trim()) missing.push('title');
  if (project.team.filter((name) => name.trim()).length === 0) missing.push('team');
  if (!project.materials.trim()) missing.push('materials');
  if (!project.history.trim()) missing.push('history');
  return missing;
}

export function projectSchema<I extends z.ZodType>(image: () => I) {
  const imageMedia = z.object({
    type: z.literal('image'),
    src: image(),
    alt: nonEmpty,
    caption: z.string().default(''),
    credit: z.string().default(''),
    /** The same view at night (the lit lightboxes); the page offers a day / night switch. */
    night: z.object({ src: image(), alt: nonEmpty }).optional(),
  });
  const youtubeMedia = z.object({
    type: z.literal('youtube'),
    id: z.string().regex(/^[A-Za-z0-9_-]{6,20}$/, 'must be a YouTube video id'),
    title: nonEmpty,
    poster: image(),
  });
  return z
    .object({
      id: asciiId('p'),
      slug: z.string().regex(slugPattern, 'must be lowercase ASCII words joined by hyphens'),
      published: z.boolean().default(false),
      title: nonEmpty,
      /** The project's place wherever projects are listed (FOUND, studio lists), lowest first; without one, after the
          numbered projects in ID order. The team sets it in the sheet's «порядок» column; projects without a number
          follow in their current order, at first the random one assigned on 2026-12-09. */
      order: z.number().int().positive().optional(),
      studio: z.string().optional(),
      /** What the project is (film, zine, mosaic…), keys from media-kinds.ts; may differ from what its studio suggests. */
      medium: z.array(z.enum(mediums)).default([])
        .refine((list) => new Set(list).size === list.length, { message: 'lists a medium twice' }),
      /** The camp shift (смена) the project was made in. */
      shift: z.literal(shifts).optional(),
      team: z.array(z.string()).default([]),
      materials: z.string().default(''),
      tags: z.array(z.string()).default([]),
      history: z.string().default(''),
      fromAuthor: z.string().default(''),
      media: z.array(z.discriminatedUnion('type', [imageMedia, youtubeMedia])).default([]),
      /** Open questions the team preview marks; see issues.ts. */
      issues: z.array(z.enum(projectIssueCodes)).default([]),
      /** From the index: whether the project's one object is settled. Derived from the objects when absent. */
      objectStatus: z.enum(objectStatuses).optional(),
      /** From the index: fields whose text is missing or unconfirmed; the preview shows placeholders instead. */
      uncertain: z.array(z.enum(uncertainFields)).default([]),
    })
    .superRefine((project, context) => {
      if (!project.published) return;
      if (project.issues.length > 0) {
        context.addIssue({ code: 'custom', path: ['issues'], message: `published project ${project.id} still has open issues` });
      }
      if (project.objectStatus && project.objectStatus !== 'certain') {
        context.addIssue({ code: 'custom', path: ['objectStatus'], message: `published project ${project.id} has an ${project.objectStatus} object` });
      }
      if (project.uncertain.length > 0) {
        context.addIssue({ code: 'custom', path: ['uncertain'], message: `published project ${project.id} still has uncertain ${project.uncertain.join(', ')}` });
      }
      for (const field of missingProjectFields(project)) {
        context.addIssue({ code: 'custom', path: [field], message: `published project ${project.id} needs ${field}` });
      }
    });
}

const unit = z.number().min(0).max(1);

// Translations (projects/<id>/en.md, hy.md; site.en.yaml, site.hy.yaml; objects' `translations`).
// Every field is optional: whatever is missing shows as a visible placeholder in that language.
const optionalText = z.string().trim().min(1).optional();

export const projectTranslationSchema = z.object({
  title: optionalText,
  studio: optionalText,
  team: z.array(nonEmpty).optional(),
  materials: optionalText,
  history: optionalText,
  fromAuthor: optionalText,
  /** Same order as the Russian media list. */
  media: z.array(z.object({ alt: optionalText, caption: optionalText, nightAlt: optionalText })).optional(),
});

const objectTranslation = z.object({ label: optionalText, alt: optionalText });

export const siteTranslationSchema = z.object({
  title: optionalText,
  menu: z.object({ lost: optionalText, found: optionalText, place: optionalText }).optional(),
  home: z.object({ lead: optionalText, keywords: z.array(nonEmpty).optional() }).optional(),
  footer: z.object({ text: optionalText, partners: z.array(nonEmpty).optional() }).optional(),
});

export function objectSchema<I extends z.ZodType>(image: () => I) {
  return z.preprocess(
    // The cut-out always sits next to its record as image.png.
    (raw) => (raw && typeof raw === 'object' && !('image' in raw) ? { ...raw, image: './image.png' } : raw),
    z
      .object({
        id: asciiId('o'),
        /** The one project that owns the object; unpublished objects may have none yet. */
        projectId: asciiId('p').optional(),
        /** Unpublished only: other projects that list the same object (a conflict to resolve). */
        alsoClaimedBy: z.array(asciiId('p')).default([]),
        /** Open questions the team preview marks; see issues.ts. */
        issues: z.array(z.enum(objectIssueCodes)).default([]),
        /** Label and alt text in English and Armenian. */
        translations: z.object({ en: objectTranslation.optional(), hy: objectTranslation.optional() }).default({}),
        published: z.boolean().default(false),
        /** The object's one text, naming it (index sheet, tab «сайт», «текст предмета»): one object, one text (Alex,
            2026-12-10). */
        label: nonEmpty,
        alt: nonEmpty,
        width: z.number().int().positive(),
        height: z.number().int().positive(),
        bounds: z.object({ x: unit, y: unit, width: unit.positive(), height: unit.positive() }),
        /** A hand correction of the object's size on the home field, where the equal-area rule makes it look too big or
            too small (1 = as the rule sets it). */
        scale: z.number().min(.5).max(1.5).optional(),
        autoCutout: z.boolean().default(false),
        image: image(),
      })
      .refine((object) => object.bounds.x + object.bounds.width <= 1.0001 && object.bounds.y + object.bounds.height <= 1.0001, {
        message: 'bounds must stay within the image (x + width ≤ 1, y + height ≤ 1)',
        path: ['bounds'],
      })
      .refine((object) => !object.published || (object.projectId && object.alsoClaimedBy.length === 0 && object.issues.length === 0), {
        message: 'a published object needs a project, no other claimants and no open issues',
        path: ['published'],
      }),
  );
}

export const pageSchema = z.object({
  title: nonEmpty.default('Покр Айрум'),
  description: z.string().optional(),
  published: z.boolean().default(false),
});

export const siteSchema = z.object({
  title: nonEmpty,
  menu: z.object({ lost: nonEmpty, found: nonEmpty, place: nonEmpty }),
  /** The home page's lead, and the keywords that run under it */
  home: z.object({ lead: nonEmpty, keywords: z.array(nonEmpty).optional() }),
  footer: z.object({
    text: nonEmpty,
    // A partner is a name, or a name with a link to its site.
    partners: z
      .array(z.union([nonEmpty.transform((name): { name: string; url?: string } => ({ name })), z.object({ name: nonEmpty, url: z.url({ protocol: /^https$/ }) })]))
      .default([]),
    instagram: z.string().regex(/^[A-Za-z0-9._]+$/).optional(),
  }),
});

// Map of places: map.yaml (places, from the team's map) and map-base.json (the drawing under them,
// from OpenStreetMap and SRTM relief), loaded together as one entry. Both are optional in a content directory.
const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);
const lonLat = z.tuple([longitude, latitude]);
const bbox = z
  .object({ west: longitude, south: latitude, east: longitude, north: latitude })
  .refine((box) => box.west < box.east && box.south < box.north, { message: 'needs west < east and south < north' });

const mapPlaceKinds = ['project', 'note', 'camp'] as const;
const mapFeatureKinds = ['contour', 'contour-index', 'water', 'cliff', 'stream', 'river', 'track', 'path', 'road', 'road-major', 'rail', 'cableway', 'building'] as const;

export const mapPlaceSchema = z.object({
  id: asciiId('pl'),
  /** Russian, as on the team's map. */
  name: nonEmpty,
  kind: z.enum(mapPlaceKinds),
  lat: latitude,
  lon: longitude,
  /** Projects made at this place; empty when not yet matched. */
  projectIds: z.array(asciiId('p')).default([]),
  /** The name in English and Armenian, from the team's translations. */
  translations: z.object({ en: z.object({ name: nonEmpty }).optional(), hy: z.object({ name: nonEmpty }).optional() }).default({}),
});

const mapBaseSchema = z.object({
  attribution: nonEmpty,
  /** Everything is drawn within the extent; the full map shows the frame. */
  extent: bbox,
  frame: bbox,
  /** Lines in drawing order; buildings and water are closed outlines. */
  features: z.array(z.object({ kind: z.enum(mapFeatureKinds), line: z.array(lonLat).min(2) })),
});

export const mapSchema = z
  .object({
    published: z.boolean().default(false),
    places: z.array(mapPlaceSchema),
    base: mapBaseSchema,
  })
  .refine((map) => new Set(map.places.map((place) => place.id)).size === map.places.length, { message: 'place ids must be unique', path: ['places'] });

export type MapData = z.infer<typeof mapSchema>;
export type MapPlace = z.infer<typeof mapPlaceSchema>;
