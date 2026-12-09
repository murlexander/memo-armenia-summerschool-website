# Agent rules: Lost & Found Покр Айрум website

Start with [README.md](README.md). Read [docs/brief.md](docs/brief.md) before product or design work, [docs/architecture.md](docs/architecture.md) before changing the stack, routes or content model, and [docs/content-pipeline.md](docs/content-pipeline.md) before touching real content.

## Public repository

- Everything committed here is public. Commit only content approved for publication under the content pipeline.
- Never commit Google Drive, Docs, Sheets or Maps links or file IDs: the team's shared folder is editable by anyone holding a link. Also never commit consent or approval records, contact details, unpublished or unapproved material, original media, or image metadata (EXIF, GPS).
- Exception: the `gh-pages` branch serves the team alpha publicly with `noindex`. It shows people's names, but never a participant's surname: teams list first names only. Deploy it only with `../memo-armenia-summerschool-private/tools/deploy-alpha.mjs`, which checks for surnames, builds and pushes; never push gh-pages any other way. After pushing `site/` changes or changing the alpha content, redeploy so the live alpha stays current. When you learn a participant's surname, add it to that script's `surnames` list.
- Visitor-facing names are "Lost & Found Покр Айрум" and "Person in History" (Человек в истории). "memo" is Alex's private shorthand: never use it in visitor-facing copy or metadata.
- Many participants are school-age. Show names exactly as approved, and nothing about a participant beyond what was approved.

## Source materials

- The team's Google Drive folder is linked at `../memo-armenia-summerschool-private/drive` (Google Drive for desktop, streaming). Its layout (Оригиналы, Проекты by studio and project, Предметы, Медиа для сайта, Тексты, Документация, Архив) is described in [docs/content-pipeline.md](docs/content-pipeline.md). Alex has edit rights there, so never create or delete anything in it unless Alex asks in the current chat. Moving or renaming is allowed only when the right place is obvious, such as an object photo outside «Предметы». Files in «Оригиналы» stay where they are; a project folder gets a copy. Otherwise leave the file where it is: the index links by file ID, so placement never breaks the site. If the link is broken, Drive is not signed in; say so instead of searching elsewhere.
- Never scan it recursively. Files download when read and the folder holds about 30 GB. Don't run `du`, `grep -R`, `cp -R`, `rsync` or image tools over whole folders. List one folder at a time, or use the Drive connector.
- Google Docs and Sheets appear there only as `.gdoc`/`.gsheet` pointer files. Read their content through Alex's Executor Google Drive connector, finding files by name under the folder "Lost n' Found in Pokr Ayrum". The sheet «индекс: проекты, предметы» (formerly «Таблица текстов и фото») has three tabs. Tab «сайт» is the source of everything visitors read, and the private `tools/sync-site.py` applies it. Its project rows hold ID pNNN, team, title, «из чего сделано», history, «от автора», cover and photos as Drive file chips, YouTube links, and the label and story of the object the row's «предмет» chip names. Its «ОБЩЕЕ» section holds the header phrase, home text, footer and the ПОКР АЙРУМ longread doc, and its «КАРТА» section holds map place names and notes. Tab «проекты» is the team's working tab for status and notes: status, links, object conflicts, and «Синтез», the team's answers, which `tools/sync-index.py` applies once recorded under `indexResolutions` in the private `source-map.yaml`. It decides which object belongs to which project. Tab «предметы» is an old list of objects and is not evidence. The team edits its layout, so find rows and columns by their headers and IDs, never by fixed positions.
- Status «готово» in the sheet means the text is editorially ready, not approved for publication. Publication approval is recorded only in the private `approvals.yaml`.

## Code

- New work goes into the Astro site in `site/` as described in the architecture doc. `prototype/` gets only fixes until it is deleted at the cutover.
- Content is unpublished unless its `published` flag is true, and that flag is set only at promotion, after approval. Content checks must fail the build for an object without exactly one project, or a published project missing objects, alt text or required fields.
- Run the affected package's `validate` script before committing. Submit all completed work to the `main` branch unless Alex directly instructs otherwise.
- For any visual change, show the result as screenshots in your report, embedded as images: every affected page at the sizes it changes (phone, portrait tablet, laptop, and wide or zoomed-out desktop as relevant). Take them headlessly with Playwright from the alpha preview and save them under `~/Documents/tmp/memo-armenia-shots/<date>-<topic>/`. Look at them yourself before reporting.
