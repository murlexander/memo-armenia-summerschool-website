# Content pipeline

How real material gets from the team's Google Drive onto the public site. Drive stays the team's working space; this repository receives only approved, publishable content.

## Where things are

**The team's Drive folder** "Lost n' Found in Pokr Ayrum", linked read-only at `../memo-armenia-summerschool-private/drive`:

| Drive path | Contents |
| --- | --- |
| «индекс: проекты, предметы» (sheet, formerly «Таблица текстов и фото») | Tab «сайт»: the source of everything visitors read. Project rows by studio hold only texts and one link (Alex, 2026-12-11): ID, a «папка» link to the project folder, team, title, «из чего сделано», history, «от автора», «текст предмета» (the object's one text, which names it: one object, one text, Alex, 2026-12-10), YouTube links in «видео» («-» for a project without video), and «порядок» (the project's place in every list of projects, 1 first). The project folder decides the photos and the object; an «ОБЩЕЕ» section with the home text, footer and the ПОКР АЙРУМ longread doc; a «КАРТА» section with map place names; a «СНОСКИ» section for footnotes to the ПОКР АЙРУМ text, each tied to the exact words it explains (added 2026-12-11; the site shows them once footnotes are built). Tab «проекты»: the team's working tab for status and notes, with links, object conflicts and the team's answers in «Синтез»; it decides which object belongs to which project. Tab «предметы»: an old list of objects, not evidence |
| «Главная, шапка, подвал и меню» (doc) | The first source of the header, home, menu and footer copy, now kept in the «сайт» tab |
| «Формат текстов второй страницы» (doc) | Project page template |
| `Галерея/Фотостанция/` | Everything the photo station shot (274 frames). Never edited, renamed or deleted |
| `Галерея/Фотостанция/Предметы/` | Objects that belong to no project yet, named by object ID: photos (`o043.jpg`, `o009_1.jpg`…) and cut-outs (`o043.png`). The cut-outs are backups of the private alpha-content: upload the new file here, or to the project folder for a paired object, whenever a cut-out changes |
| `Галерея/1 смена/`, `Галерея/2 смена/` | Phone and camera photos and video from both shifts, by participant, about 25 GB. Never edited, renamed or deleted; never bulk-copied |
| `Проекты/Студия …/pNNN <название>/` | One folder per project page, inside its studio. It holds copies of the photos chosen for the page, the project's paired object as a photo (`oNNN.jpg`) and a cut-out (`oNNN.png`), and its text docs. It keeps one photo per object view: another project's object stays in that project's folder or in `Предметы/`. Every photo the page shows is numbered `01_<source name>.jpg`, `02_…` in page order, with `01` as the cover. A photo that lives elsewhere, such as in `Галерея/`, is copied in and the copy is numbered. A night photo is numbered `NN_ночь_<source name>` after the day photo it replaces; the sync ignores night photos. Only Alex numbers files |
| `Лонгрид/` | The ПОКР АЙРУМ page, the same way: the longread drafts («Третья страница_final») and numbered copies of its photos in page order |
| `Тексты/` | The team's other working docs: transcripts, translations, checklists |
| `Архив/` | Retired sheets, duplicates and empty folders. `Дубли предметов из проектов/` holds the object photos removed from project folders on 2026-12-09, each renamed `pNNN <old name>` |

The structure dates from 2026-12-09. A photo's path is: the original in `Галерея/`, then a numbered copy in its project folder. The «сайт» tab's «папка» cell links each project's folder for the team; the sync finds folders by their pNNN prefix. `tools/sync-site.py` takes a page's photos from the folder's numbered files, and a folder without them, such as a film's, leaves the page's photos as they are. Since 2026-12-09 every project folder with photos on the site is numbered. The folder's cut-out `oNNN.png` should be the object the «проекты» tab gives the project, and the sync reports a difference. Since 2026-12-11 the tab has no photo or object chips. Moving or renaming a file keeps its Drive ID, so chips and the sync (which match by ID) survive moves. A copy is a new file with a new ID.

Make every move, rename, copy or delete through the Executor Drive API, never through the Drive mount. The mount silently reverts moves of files Alex doesn't own, and deleting or removing a folder someone else owns orphans it: it disappears for everyone but its owner, who has to find it with `is:unorganized owner:me` in Drive. The API refuses such changes with an error instead.

Docs and Sheets are only pointer files in the Drive mount; read them through the Executor Google Drive connector (export docs as Markdown and the sheet as CSV; download `.docx` files and convert them).

**The private companion folder** `../memo-armenia-summerschool-private/` is a local git repository with no remote:

- `source-map.yaml`: Drive file IDs, original file names and, for shared docs, the section belonging to each project, mapped to project and object IDs.
- `approvals.yaml`: per project, what the team approved for publication (text revision, display names, photos, video), who approved it and when.
- `staging/<project-id>/`: the latest normalized import.

## Steps

1. **Import.** Read the sheet through the connector: the «сайт» tab with `tools/sync-site.py` for the texts, photos and general copy, the «проекты» tab with `tools/sync-index.py` for statuses and object ownership. The private README's «Updating the alpha from the sheet» has the procedure. Save each snapshot in `staging/`, update `source-map.yaml`, and commit in the private repository. Review `git diff` against the previous import to see what the team changed.
2. **Resolve.** Raise sheet problems with the team rather than guessing: an object photo listed for two projects, several projects sharing one doc, missing texts or titles. Record each resolution in `source-map.yaml`.
3. **Approve.** A project may go public only when `approvals.yaml` records the team's approval of its current text, display names, photos and video. «готово» in the sheet is not approval. A change after approval needs approval again.
4. **Promote.** Write the approved text into `site/src/content/projects/<project-id>/ru.md`. Make the web masters from the chosen originals with the private tools: `tools/webimage.swift` applies orientation and writes an sRGB JPEG of at most 2400 px on the long edge, a re-encode with sharp drops what metadata is left, and files get ASCII names. `check-content` fails on any image in the content directory that carries EXIF, XMP, IPTC or PNG text, has a colour profile other than sRGB, or is over 2400 px on its long edge. Set `published: true`.
5. **Check and ship.** Run `validate`, commit to `main`, and let CI deploy.

Never overwrite local editorial changes silently. When a source disappears from Drive, report it; don't unpublish automatically.

## Object cut-outs

Each object is delivered as a PNG with a transparent background, named by its photo number, with even padding around the object and nothing mirrored. A machine cut-out comes from the private `tools/cutout.swift`, which prints the alpha bounds the collage needs; strip the small `eXIf` chunk it leaves with `exiftool -all=`, as its header says, or `check-content` fails. Every cut-out gets a visual check before promotion. A machine cut-out keeps a pale rim of the photo backdrop, which shows on the night theme. The private `tools/defringe.mjs` removes it: run it on every new or re-made cut-out before the visual check, and look at the result on both the light and the dark paper. Backdrop that shows through a hole or tear inside an object is cleared only for objects listed in the private `cutout-holes.tsv`, because keying an unlisted object would eat its own white parts.

## Before anything real is published

Confirm for each project, outside this repository:

- consent from participants (and a parent or guardian for minors) and from any interviewees;
- permission to publish every photo, text and video;
- the display name or pseudonym and its spelling;
- whether a location can safely be shown;
- credit lines for photos and video;
- any restriction on embedding or reuse.
