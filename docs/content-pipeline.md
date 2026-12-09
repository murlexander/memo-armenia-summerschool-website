# Content pipeline

How real material gets from the team's Google Drive onto the public site. Drive stays the team's working space; this repository receives only approved, publishable content.

## Where things are

**The team's Drive folder** "Lost n' Found in Pokr Ayrum", linked read-only at `../memo-armenia-summerschool-private/drive`:

| Drive path | Contents |
| --- | --- |
| «индекс: проекты, предметы» (sheet, formerly «Таблица текстов и фото») | Tab «сайт»: the source of everything visitors read. Project rows by studio with ID, team, title, «из чего сделано», history, «от автора», cover and photos as Drive file chips, YouTube links, and the object's label and story; an «ОБЩЕЕ» section with the header phrase, home text, footer and the ПОКР АЙРУМ longread doc; a «КАРТА» section with map place names and notes. Tab «проекты»: the team's working tab for status and notes, with links, object conflicts and the team's answers in «Синтез»; it decides which object belongs to which project. Tab «предметы»: an old list of objects, not evidence |
| «Главная, шапка, подвал и меню» (doc) | The first source of the header, home, menu and footer copy, now kept in the «сайт» tab |
| «Формат текстов второй страницы» (doc) | Project page template |
| `Оригиналы/` | Every original photo from the photo station (274). Originals stay here for good; a project folder holds a copy. An original with no copy in any project folder is not yet sorted |
| `Проекты/Студия …/<project>/` | One folder per project, inside its studio: copies of the project's photos, video and text docs (some texts are `.docx`). Some studios keep an extra level (`проекты/`, `1 смена/`, `зины/`) |
| `Предметы/` | Object photos named by object ID (`o043.jpg`, `o009_1.jpg`…), not yet cut out |
| `Медиа для сайта/` | Alex's edits: `сырые копии/` and `обработанные/`. An edited picture reaches the site once its chip replaces the original's in the index |
| `Тексты/` | The team's working docs: the longread drafts («Третья страница_final»), transcripts, translations, checklists |
| `Документация/1 смена/`, `Документация/2 смена/` | Raw per-participant photos and video from both shifts, about 25 GB: what happened around the school, unsorted. Longread source only; never bulk-copy |
| `Документация/Прогулки, люди, пейзажи/` | Copies of originals that belong to no single project: walks, people, landscapes |
| `Архив/` | Retired sheets and empty folders |

The structure dates from 2026-12-09. A photo's path is: original in `Оригиналы/`, a copy in its project folder, an edit in `Медиа для сайта/`. The index chip may point at any of the three; the site shows whichever file the chip names. Moving a file keeps its Drive ID, so the index chips and `tools/sync-site.py` (which match by ID) don't notice moves; a copy or re-upload is a new file the index doesn't know, so its chip has to be set by hand.

Docs and Sheets are only pointer files in the Drive mount; read them through the Executor Google Drive connector (export docs as Markdown and the sheet as CSV; download `.docx` files and convert them).

**The private companion folder** `../memo-armenia-summerschool-private/` is a local git repository with no remote:

- `source-map.yaml`: Drive file IDs, original file names and, for shared docs, the section belonging to each project, mapped to project and object IDs.
- `approvals.yaml`: per project, what the team approved for publication (text revision, display names, photos, video), who approved it and when.
- `staging/<project-id>/`: the latest normalized import.

## Steps

1. **Import.** Read the sheet through the connector: the «сайт» tab with `tools/sync-site.py` for the texts, photos and general copy, the «проекты» tab with `tools/sync-index.py` for statuses and object ownership. The private README's «Updating the alpha from the sheet» has the procedure. Save each snapshot in `staging/`, update `source-map.yaml`, and commit in the private repository. Review `git diff` against the previous import to see what the team changed.
2. **Resolve.** Raise sheet problems with the team rather than guessing: an object photo listed for two projects, several projects sharing one doc, missing texts or titles. Record each resolution in `source-map.yaml`.
3. **Approve.** A project may go public only when `approvals.yaml` records the team's approval of its current text, display names, photos and video. «готово» in the sheet is not approval. A change after approval needs approval again.
4. **Promote.** Write the approved text into `site/src/content/projects/<project-id>/ru.md`. Run `scripts/import-media` on the chosen originals through the Drive link: it applies orientation, converts HEIC and large JPEGs to sRGB web masters of at most 2400 px, strips metadata and renames to ASCII. Set `published: true`.
5. **Check and ship.** Run `validate`, commit to `main`, and let CI deploy.

Never overwrite local editorial changes silently. When a source disappears from Drive, report it; don't unpublish automatically.

## Object cut-outs

Each object is delivered as a PNG with a transparent background, named by its photo number, with even padding around the object and nothing mirrored. `scripts/import-media` measures the alpha bounds the collage needs, and every cut-out gets a visual check before promotion. A machine cut-out keeps a pale rim of the photo backdrop, which shows on the night theme. The private `tools/defringe.mjs` removes it: run it on every new or re-made cut-out before the visual check, and look at the result on both the light and the dark paper. Backdrop that shows through a hole or tear inside an object is cleared only for objects listed in the private `cutout-holes.tsv`, because keying an unlisted object would eat its own white parts.

## Before anything real is published

Confirm for each project, outside this repository:

- consent from participants (and a parent or guardian for minors) and from any interviewees;
- permission to publish every photo, text and video;
- the display name or pseudonym and its spelling;
- whether a location can safely be shown;
- credit lines for photos and video;
- any restriction on embedding or reuse.
