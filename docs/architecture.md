# Architecture

Current technical decisions for the real-content site. The prototype-phase plan is in git history (`PROTOTYPE_PLAN.md`, removed 2026-11-11).

## Stack

- **Astro, static output, TypeScript.** The site is a few page types plus about 40 project pages and a longread, so it needs real shareable URLs, content collections and a build-time image pipeline, not a client-side app.
- **Astro markup and a small script for the object field.** The collage uses the seeded solver in `site/src/lib/collage-layout.ts` ([placement contract](collage-algorithm.md)). Astro renders the links, labels and images; the browser receives only the geometry needed to place them for its screen. Resizing, fresh visit seeds and Back restoration work without a client framework.
- **MDX** for the longread, so it can place photos and YouTube embeds inline.
- **One build path, one deploy.** GitHub Actions builds `site/` and deploys it to GitHub Pages, with Astro's `base` set to `/memo-armenia-summerschool-website/` until the project has its own domain. Until the cutover, the `gh-pages` branch serves the team alpha (first names only, never a participant's surname), deployed from the private repo's `tools/deploy-alpha.mjs`; at cutover, delete `prototype/` and the `gh-pages` branch.

## Migration

1. Scaffold `site/`. Prove one real project with several objects, the FOUND catalogue and the longread before importing everything.
2. Check the base path, direct reloads of every route, image paths, keyboard navigation and the browser Back button.
3. Measure the collage with every real cut-out, up to about 100: mobile layout time, image payload, extreme aspect ratios, and scroll position on return.
4. Switch over in one step and remove the prototype's two build variants.

Rename nothing in `prototype/` beforehand. The new site replaces it.

## Routes

| Route | Page |
| --- | --- |
| `/` | LOST: object field and home text |
| `/found/` | FOUND: project catalogue |
| `/found/<slug>/` | Project page |
| `/pokr-ayrum/` | ПОКР АЙРУМ longread |

Russian lives at the root; `/en/` and `/hy/` mirror every page (views in `site/src/views/`, thin routes in `site/src/pages/`). A fixed ENG / RUS / ARM switch in the bottom-right corner links to the same page in each language. Russian is the working version; English and Armenian follow its layout and show a visible placeholder (`Pending`) for every text not yet translated, never Russian text. Open questions and conflict notes appear on the Russian pages only.

## Content model

Astro content collections, read from the directory in `SITE_CONTENT_DIR` (absolute path) or by default `site/src/content/`, which holds a small fictional fixture. Schemas live in `site/src/lib/schemas.ts` and serve both the build and the content checks.

```text
site.yaml                         title, header phrase, menu, home text (a lead and keywords), footer
projects/<project-id>/ru.md       one project, all in frontmatter; its images sit alongside in media/
objects/<object-id>/index.yaml    one object: projectId, label, alt text, pixel size, alpha bounds
objects/<object-id>/image.png     the cut-out, transparent background
pages/pokr-ayrum/ru.mdx           longread; images alongside (en.mdx, hy.mdx for translations)
projects/<project-id>/en.md, hy.md  optional translations: title, studio, team, materials, history, fromAuthor, media alt/caption
site.en.yaml, site.hy.yaml        optional translations of site.yaml text (objects carry theirs under `translations`)
map.yaml, map-base.json           places (name, note, coordinates, projectIds) and the self-drawn base map (OpenStreetMap-derived); shown on ПОКР АЙРУМ and, per project, as «Где это»
```

- **IDs are permanent and ASCII.** Object IDs are the object numbers in the index sheet's «предметы» tab (`o001`…`o093`); the object photos on Drive are named after them (`o043.jpg`, or `o009_1.jpg`… for several). Project IDs are assigned at first import (`p001`…) and never reused. Slugs are transliterated titles; once published, a slug only changes with a redirect from the old one. Titles, file names and sheet rows are mutable and are never used as keys.
- **Each object stores its `projectId` once;** a project's objects are derived. Exactly one owner per object once published. Unpublished objects may still have no project, or list other claimants in `alsoClaimedBy`; projects and objects may carry `issues` codes (`site/src/lib/issues.ts`). Objects without a project are not shown anywhere until one takes them. The team preview shows what is missing as dashed placeholders (text, photos, video, place) and grey or red circles (objects); open questions themselves live in the index, not on the site. Published content can carry none of them.
- **One project, one object.** In the team preview LOST and FOUND give each project one place: its object when that is settled, a grey circle when it is uncertain (a conflict, a link only by description, two objects for one project or two projects for one object; once a project is marked «готово», the object its own index row names wins over others linked to it only from the objects tab), a red circle when none is known. Project pages show the same circle. A project's `objectStatus` (`certain`, `uncertain`, `unknown`) and `uncertain` text fields (`title`, `team`, `materials`, `history`, `fromAuthor`, shown as placeholders) come from the index through the private `tools/sync-index.py`; without `objectStatus` the status is derived from the objects (`objectStatus()` in `issues.ts`). Published projects must be `certain` with no uncertain fields.
- **FOUND filter.** Chips above the catalogue filter by studio, medium and shift (`CatalogueFilters.astro`): OR within a group, AND across groups, the choice kept in the URL query (`?studio=Зины&medium=film,zine`) so it can be shared. A group appears only with at least two values among the listed projects; in English and Armenian the studio group waits until every studio name is translated in the projects' `en.md`/`hy.md`. Without JavaScript the bar is hidden and all projects show.
- **Project page.** Three blocks: who (team and studio), from what and the object, with «Где это» (the small map) on the right; «История проекта» and «От автора» (shown without the quotation marks around the whole statement) with the main photo or video on the right (the film studio's main piece is its video, and films have no place on the map); then the remaining process photos in one row. Photos open full screen. An image may carry a `night` version (the lit lightboxes); the page then offers a day / night switch. The back link returns to LOST, FOUND or the map, whichever the visitor came from (FOUND by default).
- **Phones.** Below 560 px every page is one column and its vertical gaps come from four steps (`--step-1`…`--step-4` in `global.css`, the «Phones» block at its end). LOST keeps the two-line title; every other page shows it on one line, so the page's own content starts on the first screen. On the place page and under LOST's map, a phone held upright keeps the map at the top of the screen as a strip while the list scrolls under it: the drawing swipes sideways inside the strip (an upward or downward swipe scrolls the page), the number that starts a row shows its marker (at every width; the row's name opens the project), and a tap on a marker brings its row right under the strip. A phone on its side has no room for both, so there the map scrolls with the page.
- **Project fields:** `id`, `slug`, `published` (default false), `title`, `studio`, `medium` (one or more keys from the fixed vocabulary in `site/src/lib/media-kinds.ts`, which holds their ru/en/hy labels; an unknown key fails the checks), `shift` (1 or 2, optional), `team` (display names as approved), `materials` (Из чего сделано), `tags`, `media` (ordered typed records: `image` with alt, caption and credit, or `youtube` with ID, title and a local poster), and the two texts История проекта and От автора as separate fields.
- **Longread:** frontmatter `title`, `description`, `published`. Images are imported relative to the file (`import photo from './media/01.jpg'`) and placed with `<Figure src={photo} alt="…" caption="…" credit="…" />` (`layout="left"` or `"right"` sets a photo beside the text, the default `"wide"` spans wider than it); a photo not chosen yet is `<PhotoSlot layout="…" hint="what it should show" />`, which only the preview build shows; video with `<YouTube id="…" title="…" poster={posterImport} />`. `<StoryProjects ids="p004 p036" />` after a passage lists the projects that grew out of it: each row is the project's cover (its first photo cropped square, a film's poster, as on FOUND), its title and team; a project with no picture yet keeps a pale square with its found object; three rows show and the rest wait under «Ещё N». All these components are provided by the page, so the MDX file imports only its images.
- **Around the longread.** Everything is derived from the MDX (`site/src/lib/longread.ts`), nothing is listed by hand. «Содержание» holds the `##` chapters, plus the `###` topics of a chapter that contains a `<StoryProjects>` block (the chapter naming studios and the team stays one line): a closed `<details>` above the text, and from 1180 px a list in the left margin that stays on screen and marks the section being read. Side photos stand inside the text column with their outer edge on its edge; from 1400 px a right-hand photo moves out into the right margin beside its paragraph, and wide photos reach from the text's left edge to that column's outer edge; between 1180 and 1400 px they keep to the column. From 1180 px a few found objects stand in the margins, about one per screen or fewer, each a link to its project (`MarginObjects.astro`, `site/src/lib/margin-objects.ts`): only projects whose object is settled, placed by a script in what is free beside the text (never over the contents, a photo in the margin or a wide photo), an object beside the story its project grew from when one is left, with a new arrangement on every visit that Back restores. They lie over the margins and take no room, so nothing moves; narrower screens, a zoomed-in laptop and a browser without the script show none. Each `##`/`###` heading carries a small link that copies the address of its section. A project named in a `<StoryProjects>` block links back from its page to the heading above that block («Эта работа выросла из истории …»). A studio named in the MDX as `[Студия стрит-арта](studio:Стрит-арт)` links to FOUND filtered to that studio (`?studio=`, the value its projects carry), as the «Студия» line and «Другие проекты студии» on a project page do. After the text: three ways on (the objects with a random one, the projects, the map below), then «Поделиться».
- **Sharing.** Every page has a share card (Open Graph tags in `Base.astro`; `og:image` only when a page passes an approved picture). The share row links to Telegram, WhatsApp, Facebook and X by their plain share URLs, copies the link, and opens the device's share menu where there is one; Instagram takes no link from a web page, so its button opens that menu or copies the link and opens Instagram. Nothing loads from the networks and nothing is counted. The glyphs are Simple Icons paths (CC0) kept in `ShareIcon.astro`.
- **Media:** web masters live next to their content, at most 2400 px on the long edge, sRGB, orientation applied before metadata is stripped. The build generates responsive sizes, which stay out of git: each page image is AVIF (quality 55) with a WebP fallback at the same widths (`site/src/components/Photo.astro`, `site/src/lib/images.ts`); the full-screen copy that photos open is WebP only. Video is YouTube only, via `youtube-nocookie.com`, and nothing loads from YouTube (thumbnails included) until the visitor presses play.

## Publication gate

- `published` is false by default and is set only by promotion in the [content pipeline](content-pipeline.md). Approval evidence stays private; public checks can only enforce structure.
- Normal builds drop unpublished projects, objects and pages at the content loader, so neither their data nor their images reach the output.
- `site/scripts/check-content.ts` runs in `validate` and CI. It fails on an object without exactly one project, a project without objects, missing alt text or required fields on published content, a published project referencing unpublished objects, cut-out size or transparency mismatches, and duplicate IDs or slugs. Problems in unpublished content are warnings; in preview, structural ones (bad references, files, alt text) fail too, while gaps the preview shows as placeholders stay warnings.
- **Team preview.** `SITE_PREVIEW=1` includes unpublished content, adds `noindex,nofollow,noarchive,noimageindex` to every page. The build refuses to run unless `SITE_OUT_DIR` is an absolute path outside this repository.

## Quality bar

Carried over from the prototype: WCAG 2.2 AA, 48 px minimum targets, visible focus, reduced-motion support, usable at 360, 768 and 1440 px and at 200% zoom, Lighthouse ≥ 90, no analytics or third-party requests before consent or interaction, and one self-hosted font family covering Cyrillic, Armenian and Latin. Unit tests cover the solver and content checks; Playwright smoke tests cover every route under the base path.
