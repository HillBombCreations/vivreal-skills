# Walk plan template

hq's `vr-walk-phase` builds every re-walk round from the reviewed walk plan, so the plan follows its
contract (hq `packages/fleet-ops/e2e-local/tools/vr-walk-phase.js`, header "Walk plan contract"). A
plan it cannot parse stops the round; a changed file no row names stops it as "uncovered file".

```markdown
## Lane A: <what the lane walks>

| Row | Lane | Steps and what PASS looks like | Browsers | files: |
|---|---|---|---|---|
| A-1 | A | <the lane's broadest check: it is the lane's end smoke row> | Chromium, WebKit | `Vivreal_Portal_Mobile:src/app/(app)/content/`, `VR_CMS_API:src/routes/collectionObjects.js` |
| A-2 | A | <one behaviour, its PASS> | Chromium, WebKit, Firefox | `VR_Secure_API:src/handlers/sites.js` |

## PRs

| Repo | PR |
|---|---|
| Vivreal_Portal_Mobile | #123 |
| VR_CMS_API | #45 |

## Files no row walks

`Vivreal_Portal_Mobile:e2e/`, `VR_CMS_API:test/`

## NOT WALKED

| NW | Row | Why the walk cannot reach it | Named proof |
|---|---|---|---|
| NW-1 | A-2 | <reason> | <the proof that stands in, and when it runs> |
```

- **Row tables.** Any table whose header has a `Lane` column and a `files:` column is a row table;
  its first cell is the row id, unique in the whole plan.
- **`files:`** holds backticked `<repo>:<path>` entries; a path ending in `/` covers everything under
  it. `none` only for a row no file can change. An empty cell or an entry without its repo fails
  review.
- **`## PRs`**: one `| <repo> | #<n> |` line per repo, each repo once. Every repo listed needs a
  walked head in the dry start's `ready.json`.
- **`## Files no row walks`**: the backticked entries a fix may touch with no row (tests, docs).
- **The end smoke lane is generated**: each lane's first row the round does not already walk. Put
  the lane's broadest check first.
- **NOT WALKED** is one table under a heading holding those words, each row `NW-<n>` naming the plan
  row it stands for; the tool copies each line verbatim into the round's brief.
