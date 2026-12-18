// Structural content checks for a content directory (fixture or real). Public checks can only
// enforce structure; publication approval is recorded privately (docs/content-pipeline.md).
import fs from 'node:fs';
import path from 'node:path';
import sharp, { type Metadata } from 'sharp';
import { parse as parseYaml } from 'yaml';
import { z } from 'astro/zod';
import { mapPlaceSchema, missingProjectFields, objectSchema, pageSchema, projectSchema, siteSchema } from './schemas.ts';

type CheckResult = { errors: string[]; warnings: string[]; summary: string };

const pathString = () => z.string().min(1);
const projectFileSchema = projectSchema(pathString);
const objectFileSchema = objectSchema(pathString);

type ProjectRecord = z.infer<typeof projectFileSchema> & { file: string };
type ObjectRecord = z.infer<typeof objectFileSchema> & { file: string };

function readYaml(file: string): unknown {
  return parseYaml(fs.readFileSync(file, 'utf8'));
}

function splitFrontmatter(source: string): { data: unknown; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  if (!match) return { data: {}, body: source };
  return { data: parseYaml(match[1]) ?? {}, body: match[2] };
}

function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ');
}

/** Longest edge of a web master, in pixels (docs/architecture.md «Media»). */
const maxMasterEdge = 2400;
const imageFile = /\.(avif|gif|heic|heif|jpe?g|png|tiff?|webp)$/i;

/** Every image file under a directory, skipping hidden files and folders. */
function imageFiles(root: string): string[] {
  return (fs.readdirSync(root, { recursive: true }) as string[])
    .filter((relative) => imageFile.test(relative) && !relative.split(path.sep).some((part) => part.startsWith('.')))
    .sort()
    .map((relative) => path.join(root, relative));
}

/** The name an ICC profile gives itself: its description tag, ICC v2 `desc` (ASCII) or v4 `mluc` (UTF-16BE). */
function iccDescription(icc: Buffer): string | undefined {
  try {
    const count = icc.readUInt32BE(128);
    for (let index = 0; index < count; index++) {
      const entry = 132 + index * 12;
      if (icc.toString('latin1', entry, entry + 4) !== 'desc') continue;
      const tag = icc.readUInt32BE(entry + 4);
      const type = icc.toString('latin1', tag, tag + 4);
      if (type === 'desc') return icc.toString('latin1', tag + 12, tag + 12 + icc.readUInt32BE(tag + 8)).replace(/\0+$/, '');
      if (type === 'mluc') {
        const length = icc.readUInt32BE(tag + 20);
        const start = tag + icc.readUInt32BE(tag + 24);
        return Buffer.from(icc.subarray(start, start + length)).swap16().toString('utf16le');
      }
    }
  } catch {
    // A profile too short for its own tag table has no name to read.
  }
  return undefined;
}

/**
 * Why an image under the content directory can't be a web master: metadata it carries (EXIF, XMP, IPTC or PNG
 * text, which can hold the camera, the time and the place), a colour profile other than sRGB, or a long edge over
 * 2400 px. An sRGB profile describes only the colours, so it may stay.
 */
function masterProblems(metadata: Metadata): string[] {
  const problems: string[] = [];
  const carried = [metadata.exif && 'EXIF', metadata.xmp && 'XMP', metadata.iptc && 'IPTC', metadata.comments?.length && 'PNG text'].filter(Boolean);
  if (carried.length > 0) problems.push(`carries ${carried.join(', ')} metadata`);
  if (metadata.icc) {
    const profile = iccDescription(metadata.icc);
    if (!profile || !/\bsRGB\b/i.test(profile)) problems.push(`has a colour profile other than sRGB (${profile ?? 'unnamed'})`);
  }
  if (Math.max(metadata.width, metadata.height) > maxMasterEdge) {
    problems.push(`is ${metadata.width}×${metadata.height}, over ${maxMasterEdge} px on the long edge`);
  }
  return problems;
}

function subdirectories(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

export async function checkContentDir(root: string, options: { preview: boolean }): Promise<CheckResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rel = (file: string) => path.relative(root, file);
  // Problems with unpublished content block a preview build but only warn in a public build.
  const report = (published: boolean, message: string) => (published || options.preview ? errors : warnings).push(message);
  // Gaps the preview marks visibly (placeholders, conflict markers) only block published content.
  const gap = (published: boolean, message: string) => (published ? errors : warnings).push(message);

  const requireFile = (entryFile: string, src: string, what: string) => {
    const target = path.resolve(path.dirname(entryFile), src);
    if (!fs.existsSync(target)) errors.push(`${rel(entryFile)}: ${what} not found: ${src}`);
    return target;
  };

  // site.yaml
  const siteFile = path.join(root, 'site.yaml');
  if (!fs.existsSync(siteFile)) {
    errors.push('site.yaml is missing');
  } else {
    const site = siteSchema.safeParse(readYaml(siteFile));
    if (!site.success) errors.push(`site.yaml: ${formatIssues(site.error)}`);
  }

  // Projects
  const projects: ProjectRecord[] = [];
  for (const dir of subdirectories(path.join(root, 'projects'))) {
    const file = path.join(root, 'projects', dir, 'ru.md');
    if (!fs.existsSync(file)) {
      errors.push(`projects/${dir}: ru.md is missing`);
      continue;
    }
    let raw: unknown;
    let body = '';
    try {
      ({ data: raw, body } = splitFrontmatter(fs.readFileSync(file, 'utf8')));
    } catch (error) {
      errors.push(`${rel(file)}: invalid frontmatter (${(error as Error).message})`);
      continue;
    }
    const parsed = projectFileSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`${rel(file)}: ${formatIssues(parsed.error)}`);
      continue;
    }
    const project = { ...parsed.data, file };
    projects.push(project);
    if (dir !== project.id) errors.push(`${rel(file)}: folder name must equal id ${project.id}`);
    if (body.trim()) warnings.push(`${rel(file)}: body text is ignored; use the history and fromAuthor fields`);
    if (!project.published && options.preview) {
      for (const field of missingProjectFields(project)) warnings.push(`${rel(file)}: missing ${field} (shown as a placeholder)`);
    }
    for (const media of project.media) {
      if (media.type === 'image') {
        requireFile(file, media.src, 'image');
        if (media.night) requireFile(file, media.night.src, 'night image');
      }
      else requireFile(file, media.poster, 'YouTube poster');
    }
  }

  // Objects
  const objects: ObjectRecord[] = [];
  for (const dir of subdirectories(path.join(root, 'objects'))) {
    const file = path.join(root, 'objects', dir, 'index.yaml');
    if (!fs.existsSync(file)) {
      errors.push(`objects/${dir}: index.yaml is missing`);
      continue;
    }
    let raw: unknown;
    try {
      raw = readYaml(file);
    } catch (error) {
      errors.push(`${rel(file)}: invalid YAML (${(error as Error).message})`);
      continue;
    }
    const parsed = objectFileSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`${rel(file)}: ${formatIssues(parsed.error)}`);
      continue;
    }
    const object = { ...parsed.data, file };
    objects.push(object);
    if (dir !== object.id) errors.push(`${rel(file)}: folder name must equal id ${object.id}`);
    const image = requireFile(file, object.image, 'cut-out');
    if (fs.existsSync(image)) {
      try {
        const metadata = await sharp(image).metadata();
        if (!metadata.hasAlpha) errors.push(`${rel(file)}: cut-out ${object.image} has no transparency`);
        if (metadata.width !== object.width || metadata.height !== object.height) {
          errors.push(`${rel(file)}: width/height ${object.width}×${object.height} do not match the image (${metadata.width}×${metadata.height})`);
        }
      } catch (error) {
        errors.push(`${rel(file)}: unreadable cut-out (${(error as Error).message})`);
      }
    }
  }

  // Identity
  const duplicates = (values: string[]) => [...new Set(values.filter((value, index) => values.indexOf(value) !== index))];
  for (const id of duplicates(projects.map((project) => project.id))) errors.push(`duplicate project id ${id}`);
  for (const slug of duplicates(projects.map((project) => project.slug))) errors.push(`duplicate project slug ${slug}`);
  for (const id of duplicates(objects.map((object) => object.id))) errors.push(`duplicate object id ${id}`);

  // Studio names are FOUND's filter values in the URL (?studio=Zine,Film), so in each language a name may hold no
  // comma, and two studios may not share one name.
  for (const lang of ['ru', 'en', 'hy'] as const) {
    const studios = new Map<string, Set<string>>();
    for (const project of projects) {
      if (!project.studio) continue;
      let name: string = project.studio;
      if (lang !== 'ru') {
        const file = path.join(path.dirname(project.file), `${lang}.md`);
        if (!fs.existsSync(file)) continue;
        try {
          const studio = (splitFrontmatter(fs.readFileSync(file, 'utf8')).data as { studio?: unknown } | null)?.studio;
          if (typeof studio === 'string' && studio.trim()) name = studio.trim();
        } catch {
          continue;
        }
      }
      studios.set(name, (studios.get(name) ?? new Set()).add(project.studio));
    }
    for (const [name, russian] of studios) {
      if (name.includes(',')) errors.push(`${lang}: studio name «${name}» has a comma, which splits FOUND's filter link`);
      if (russian.size > 1) errors.push(`${lang}: studios ${[...russian].join(', ')} share the name «${name}», so FOUND's filter can't tell them apart`);
    }
  }

  // Object ↔ project
  const projectsById = new Map<string, ProjectRecord[]>();
  for (const project of projects) projectsById.set(project.id, [...(projectsById.get(project.id) ?? []), project]);
  for (const object of objects) {
    for (const id of object.alsoClaimedBy) {
      if ((projectsById.get(id) ?? []).length !== 1 || id === object.projectId) errors.push(`${rel(object.file)}: alsoClaimedBy names unknown or own project ${id}`);
    }
    if (object.alsoClaimedBy.length > 0) warnings.push(`${rel(object.file)}: also claimed by ${object.alsoClaimedBy.join(', ')}`);
    if (!object.projectId) {
      gap(object.published, `${rel(object.file)}: object has no project`);
      continue;
    }
    const owners = projectsById.get(object.projectId) ?? [];
    if (owners.length !== 1) {
      errors.push(`${rel(object.file)}: needs exactly one project, found ${owners.length} with id ${object.projectId}`);
      continue;
    }
    if (object.published && !owners[0].published) {
      errors.push(`${rel(object.file)}: published object belongs to unpublished project ${object.projectId}`);
    }
  }
  for (const project of projects) {
    const own = objects.filter((object) => object.projectId === project.id);
    const claimed = objects.filter((object) => object.alsoClaimedBy.includes(project.id));
    if (own.length + claimed.length === 0) gap(project.published, `${rel(project.file)}: project has no objects`);
    // The index's verdict and the objects must agree: a settled project owns exactly one unshared object.
    if (project.objectStatus === 'certain' && (own.length !== 1 || claimed.length > 0 || own[0].alsoClaimedBy.length > 0)) {
      gap(project.published, `${rel(project.file)}: objectStatus is certain, but it owns ${own.length} and shares ${claimed.length} objects`);
    }
    if (project.published) {
      for (const object of own.filter((item) => !item.published)) {
        errors.push(`${rel(project.file)}: published project references unpublished object ${object.id}`);
      }
    }
  }

  // Map: a place naming no known project leads nowhere (a public map leaves it out, see shownPlaces in map.ts).
  const mapFile = path.join(root, 'map.yaml');
  if (fs.existsSync(mapFile)) {
    const map = z.object({ places: z.array(mapPlaceSchema) }).safeParse(readYaml(mapFile));
    if (!map.success) errors.push(`map.yaml: ${formatIssues(map.error)}`);
    else {
      for (const place of map.data.places) {
        for (const id of place.projectIds.filter((projectId) => !projectsById.has(projectId))) warnings.push(`map.yaml: place ${place.id} names unknown project ${id}`);
      }
    }
  }

  // Longread
  const longreadFile = path.join(root, 'pages', 'pokr-ayrum', 'ru.mdx');
  if (!fs.existsSync(longreadFile)) {
    warnings.push('pages/pokr-ayrum/ru.mdx is missing; the page shows a placeholder');
  } else {
    const { data, body } = splitFrontmatter(fs.readFileSync(longreadFile, 'utf8'));
    const page = pageSchema.safeParse(data);
    if (!page.success) errors.push(`${rel(longreadFile)}: ${formatIssues(page.error)}`);
    const published = page.success && page.data.published;
    for (const tag of body.match(/<Figure\b[^>]*>/g) ?? []) {
      if (!/\balt\s*=\s*(?:(["'])\s*(?!\1)\S|\{\s*(?!(["'`])\s*\2\s*\})[^\s}])/.test(tag)) report(published, `${rel(longreadFile)}: Figure without alt text: ${tag}`);
    }
    for (const tag of body.match(/<YouTube\b[^>]*>/g) ?? []) {
      if (!/\btitle=/.test(tag) || !/\bposter=/.test(tag)) report(published, `${rel(longreadFile)}: YouTube needs title and poster: ${tag}`);
    }
    for (const image of body.match(/!\[\s*\]\([^)]*\)/g) ?? []) {
      report(published, `${rel(longreadFile)}: image without alt text: ${image}`);
    }
    for (const relative of body.match(/(?<=from\s+['"])\.{1,2}\/[^'"]+(?=['"])/g) ?? []) {
      requireFile(longreadFile, relative, 'import');
    }
  }

  // Media: every image, published or not, since a master is made once, before it is published.
  for (const file of imageFiles(root)) {
    try {
      const problems = masterProblems(await sharp(file).metadata());
      if (problems.length > 0) errors.push(`${rel(file)}: ${problems.join('; ')}`);
    } catch (error) {
      errors.push(`${rel(file)}: unreadable image (${(error as Error).message})`);
    }
  }

  const visible = (entry: { published: boolean }) => options.preview || entry.published;
  const summary = `${projects.filter(visible).length} projects and ${objects.filter(visible).length} objects `
    + `${options.preview ? 'in preview (published or not)' : 'published'}; ${projects.length} projects and ${objects.length} objects in total`;
  return { errors, warnings, summary };
}
