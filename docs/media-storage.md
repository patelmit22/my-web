# Photos and clips: from the database to Firebase Storage

## Why
Atlas entries, Work tasks and Games used to keep every photo and clip inside
the Realtime Database record as base64 text. Signing in opened listeners on
all of those lists at once, so every visit downloaded every photo and video,
whatever tab was open, and kept them all in memory.

## What changed (branch `claude/media-out-of-database`)
1. New uploads go to Firebase Storage under `media/<entries|tasks|games>/<id>/`.
   The record keeps only `url` and `storagePath`. If Storage refuses or times
   out, that file is saved inline as before, so nothing is lost.
2. Pages render `url` when present and fall back to `data` (`src/utils/mediaSrc.ts`).
3. Work board, Games and Fun vault listeners start the first time that tab is
   opened, so landing on Home no longer pulls their photos.
4. Edits to an existing task or game wait until live data has arrived. The
   local cache has photos stripped, and saving from it would drop them.

## Not done yet (needs Mit's go-ahead)
- `src/utils/mediaMigration.ts` moves existing inline photos into Storage.
  It is not wired into the app. `planInlineMediaMove()` only reads and reports;
  `moveInlineMedia()` rewrites records. Until it runs, old photos still load
  inline when their tab opens.
- Firebase Storage rules are not in this repo. They must allow signed-in
  family members to read and write `media/**`, as they already do for
  `fun-vault/**`. If they don't, uploads quietly fall back to inline saves.
