---
name: vivreal-migrator-knowledge
description: 'Use when migrating an external website into the Vivreal CMS (/migrate), turning an exemplar site into an identity kit for the template picker (/template), restyling a live site in place, or working in Vivreal_Site_Migrator: its gates, the parity standard, audits, deep extraction and kit publish checks. Its agents are the vivreal-site-migrator plugin. Triggers on: site migration, Site_Migrator, /migrate, /template, restyle, identity kit, template picker, picker tile, kit stage, cutover, crawl, site audit, site-loader, studio gate, Blank-buildable, census, CAPABILITIES.md.'
---

# Vivreal_Site_Migrator: knowledge digest

**Cross-repo flows, decisions and maps:** the vivreal-hq dev docs under `${VIVREAL_REPOS}/_wt/hq-main/docs/dev-docs/`, starting at `03-use-cases/U34-how-the-migrator-works.md`; `npm run docs:route -- "migrator"` from vivreal-hq names the rest. This skill and the repo's `CLAUDE.md` own the repo's internals.

**Using this skill.** It is loaded into the caller's own context; there is no expert agent to dispatch. Cite file:line at the deploy line's SHA for anything you act on, and re-derive any count or roster from source before you rely on it.

Source of truth: `Vivreal_Site_Migrator` `CLAUDE.md` (and the docs it links) at `origin/master`.

Last synced: 2026-10-28 at `origin/master` `dfbfdd3` (deployed line is `origin/master`; this repo has NO GitHub Actions, so a push triggers nothing; per-skill baseline in vivreal-skills `scripts/skill-sources.json`)

Agent-driven repo with **three modes**: `/migrate` (migrate an external site's content into the Vivreal CMS, 1:1 data/structure parity), `/template` (turn an exemplar site into a reusable renderer identity kit: the exemplar's design grammar copied faithfully, while content, nav words, section order and brand facts are the kit's own, owner decision 2026-10-14), and **live-site restyles** (restyle an ALREADY-LIVE site in place, see the restyle section). The repo is the **orchestrator only**, renderer components live in the renderer repo; net-new components are authored there via the template track's `component-builder` agent, never as migrator code. Read `CLAUDE.md` at `origin/master` first (committed 2026-09-25); `docs/migration-flow.md` + `docs/template-flow.md` carry the detail. The agents are no longer in this repo's `.claude/agents/` (moved 2026-10-06, #73): they are the **`vivreal-site-migrator` plugin** in the vivreal-skills marketplace, the five stage agents (`ingest`, `collections`, `integrations`, `site`, the USER-GATED `cutover`), the template-era trio (`kit-designer`, `component-builder`, `page-confirm`), `studio-confirm` (the editability authority), `studio-registrar` (portal-side palette/editor/whitelist registration) and `migration-estimator`, plus the `/migrate` and `/template` commands. The loader is extracted into `packages/site-loader`, installable as `@hillbombcreations/site-loader` (read its version from `packages/site-loader/package.json`; it runs inside VR_Secure_API's `instantiateTemplateWorker` in prod, pinned exactly; this skill owns it, see the site-loader section), exposing `instantiateBlueprint` so the portal TEMPLATE PICKER can instantiate published blueprints.

## /migrate pipeline + gates

`crawl` (`commands/crawl.js <url> --max-pages=120 --deep`, deep = a second Playwright engine in `src/capture/deepCapture.js`; probe-discovered dead-404 routes dropped by `src/capture/deadPageFilter.js`; Elementor body recovery via `collectTopLevelBlocks` in `src/capture/extractInPage.js`; Shopify catalog facets auto-enriched into `capture.commerce`, backfillable via `commands/enrich-commerce.js`) → `ingest` agent → `collections` + `integrations` agents (parallel; then the deterministic `commands/build-derived-collections.js` step, e.g. `buildHomeComparisonRows`) → `site` agent (LAST, binds only to keys collections emitted) → `commands/assemble-blueprint.js --gap-policy` → `commands/preview-bundle.js` + `serve-preview.js` → **audit** → Studio validation → `commands/load.js` (**user-gated cutover**). `captures/<domain>/` is gitignored and fully regenerable.

`/migrate <url>` runs it end to end with **3 human approval gates**: **Gate 1** pre-flight (URL + crawl scope, brand name, drives the `<key>.vivreal.io` subdomain, rendered brand, AND the Templates branch name, target group, gap policy, AND kit selection: `commands/select-kit.js` matches the vertical to an authored kit and writes `kit.json`, styling only, client brand always wins). **Gate 2** pre-creation (blueprint summary + per-page parity diff + screenshots; zero data/structure defects expected). **Gate 3** cutover (dispatches the `cutover` agent against production).

**Cutover:** default target is a **provisioned prospect-owned demo account** (VR_Main_API `provisionDemoAccount.js`, same brand name as assemble), deploys noindex; pass `--live` ONLY at genuine go-live. `load.js --deploy` triggers the Deploy-Site Step Function via `POST /api/deploySite` (blank-template sites don't auto-deploy) and the `/api/revalidate` cache webhook; resume-safe via `load-state.json`. The loader drops pages bound only to zero-object collections (`convertBlocks` in the site-loader package). **Closing gate (MANDATORY after every deploy): `commands/verify-live.js`**, an HTTP-status sweep is NOT enough (Next streams a 200 shell and can `notFound()` mid-stream); it browser-drives every blueprint page checking hydrated-404 swap, a hydrated-content floor, TRUE-pixel image sharpness (density-corrected, re-decoded per `currentSrc`), and same-origin favicon links. **Hardened further post-firstmigration.example**, the firstmigration.example migration cutover (below) surfaced gaps this gate now closes; treat `verify-live.js` as the authoritative post-deploy check, not a formality.

**The firstmigration.example cutover**, a real `/migrate` run that exercised the pipeline end to end and fed fixes back in: closed parity-audit gaps (4A/4B live-DOM parity), Studio-editability-gate fixes (stage 11b), and capture/crawl fixes upstream in `src/capture/`. Treat it as evidence the audit gates catch real regressions, not a checklist step to skim.

## /template pipeline (identity kits)

`/template <exemplar-url>`: **scout → design gate → build (Round A/B) → validate**, with its own user gates. **GATE 1**, the `kit-designer` agent live-scouts the exemplar, writes the design brief (HANDOFF doc) + question set. **Round A**, kit authoring (persona + theme + chrome + home); **Round B**, the page walk, each exemplar page authored in its grammar (section order and words stay the kit's own). **Validate**, `commands/{confirm-site,confirm-page,exemplar-diff,rebrand-capture,harden-demo,distill-kit}.js`; the `page-confirm` agent rates every section MATCH / ADAPTATION / SURPLUS / DEFECT. **GATE 3** ships only when the **kit quota** is met: Nav 1 · Header-hero variant 1 · Landing structured components ≥3 · Motion preset 1 · Page type (new `format`) ≥1 (knobs don't count). Kits live in `kits/authored/*.json`; three bakery kits shipped there (Levain, Poilâne/"Old Mill Bakehouse", Ansel). Musician template #1 **"poster-pop"** (MOTEL SATURN) shipped as a FOURTH industry template, but it was NOT distilled into `kits/authored/` (evidence it exists: renderer 1.40/1.41, site-loader 0.2.3/0.2.4, `docs/projects/industry-example-site-templates/HANDOFF-MUSICIAN-1.md` + `HANDOFF-MUSICIAN-PAGES.md`, `publish-out/musician-woozy`), note the asymmetry so nobody hunts for a musician JSON kit. **RESALE-1 "Marlowe & Kept"** (resale/thrift vertical) shipped alongside renderer 1.50.0 and the site-loader 0.3.x line, the fifth industry template; ride the same release-train discipline (renderer publish → site-loader pin bump → capability manifest regen) before treating it as fleet-safe. `component-builder` is the aesthetic-matching component authority: TEMPLATE mode builds net-new in the renderer repo, MIGRATION mode reuses best-fit only. Publishing: `commands/publish-template.js` + `infra/site-templates-bucket.yaml` (S3), the portal picker then instantiates via `instantiateBlueprint`.

**Studio-editability gate (template-flow stages 5b + 11b).** Stage **5b, Studio registration**: the `studio-registrar` agent handles portal-side palette/editor/whitelist registration for each kit surface. Stage **11b, STUDIO GATE**: `commands/confirm-studio.js` (page coverage · editor-stub scan · no-edit Save-All roundtrip) → STUDIO PASS, then the `studio-confirm` agent runs the agent edit walk with a classification ledger, verifying every kit surface is editable in the real portal Studio. Supporting modules `src/studio/{mintCookies,saveRoundtrip,siteValuesMerge,surfaceInventory}.js`; tests `tests/studio-save-roundtrip.test.js` + `tests/studio-sitevalues-save.test.js`; `commands/mint-studio-cookies.js` is now a thin wrapper over `src/studio/mintCookies.js`. Walk-2 benign save materializations are pinned as non-FAIL in `saveRoundtrip`.

**Vivreal Content template-site rule** (docs/template-flow.md): every site instantiated from a template (validation, demo, smoke, showcase) is created on the **Vivreal Content** group, groupName "Vivreal Content", key `vivrealcontent`, `_id <look up by key vivrealcontent>`.

**Release train** (template-flow.md §6b + `docs/fleet-release-train.md`): any kit that shipped renderer/site-loader surface rides renderer publish → capability manifest regen FROM THE PUBLISHED TARBALL (`npm run gen-capabilities`; a dev dist stamps a false version) → site-loader version bump → manual `npm publish` of site-loader (there is no CI here) → VR_Secure_API pins the new site-loader EXACTLY with a tripwire test and backports it (Secure #322 took 0.7.1 into v2.20.1). Prove a publish with `npm view @hillbombcreations/site-loader@<v>` (gitHead, shasum) against the tarball, not with the publish command's exit code.

**Kit gates (2026-10):** `npm run lift-gate:all` clears every authored kit (15 of 15 on 2026-10-03/04), `npm test` is `scripts/test-all.js` over the root and the site-loader suites, and the portal's `kit:validate` proves a kit is EDITABLE in Studio, not just renderable. Run the published site-loader's suite too (277 of 277 at 0.7.1).

## The Blank-buildable gate (owner, 2026-11-11; every new template and every migrated site)

The owner's standard: an owner can build every page a site holds again from a Blank page in Studio, and edit and customise it like every current template. It is proved on the **INSTANTIATED** site, the one the platform made, never on the kit blueprint or the capture: Secure's `convertPages` turns blueprint pages into sections at instantiation, so a blueprint is not the shape an owner gets. Template validation that never read an instantiated site let 96 stored settings over 16 published templates stand with no Studio control until the census counted them (decisions W-BB-2, 2026-11-11). Three parts, all required:

1. **The per-section census at 0 NOT BUILDABLE.** vivreal-hq `packages/fleet-ops/blank-buildable`; its `README.md` is the runbook and outranks this summary (read it at hq `main`). Fetch the site's `siteDetails` ONCE, throttled, into the session scratchpad as `{ app: { siteId }, body }` (the README's snapshot loop, for that one Amplify app; the key read with a `--query` naming only `API_KEY`, never printed, and every `--output text` through `tr -d '\r'`); it holds customer content, so never commit it. Read the portal's reach at a named ref, `git -C "$VIVREAL_REPOS/_wt/Vivreal_Portal_Mobile-read" show <ref>:src/data/generated/blank-buildable-reach.json > <scratchpad>/reach.json`, then from vivreal-hq run `node packages/fleet-ops/blank-buildable/cli.js --sites <snapshot dir> --reach <scratchpad>/reach.json --by-site`. PASS is exit 0 with the control, cross-check and gap-control lines printed. Exit 1 lists each `NOT BUILDABLE` and `DEAD` item. Exit 2 is VOID and never a pass (a v1 reach, a failed control, a matcher disagreement). The reach must be **v2** (`reachVersion: 2` plus a `sectionConfig` table), read under the contract in release plan section 15 (vivreal-hq `docs/projects/release-plan-open-backlog/plan-remaining-work.md`) and its amendments 1 to 3: a binding with no `displayAs`, or one held by a block the reach lists in `ignoresDisplayAs`, is keyed `block:<dispatchId>`; a photo key stored as a plain address is creatable when Studio's photo control writes that key; `P.*` covers paths under `P.` and `P[` only, and an exact entry covers only itself.
2. **A Studio rebuild from Blank.** Every page made again in Studio, starting from a Blank page and adding each section from Studio's own section picker (never a template, a copy or a preset that brings the sections with it), then compared with the stored page on its sections in order AND on every per-section settings path, each set through a Studio control on THAT section. A rebuild cut for time is NOT RUN, and the gate is not passed (walk 2 cut it and reported only the settings it had judged).
3. **Full edit and customise, like every current template:** `studio-confirm`'s classification ledger with no un-waived non-EDITABLE row, and, for a kit, `npm run kit:validate -- --kit <kit>` green in the portal.

**Fix by cause.** A setting the renderer reads that Studio cannot set gets a Studio control (`studio-registrar`) and a regenerated reach (portal `node scripts/gen-blank-buildable-reach.mjs`, never hand-edited). A setting the renderer ignores on that section is removed from the kit, and from a stored site by a reviewed ops one-shot (`vivreal-workflow:ops-one-shot`), never given a control (owner W-BB-2). A `DEAD` key is the data cleanup, never a control or a remainder entry. `node packages/fleet-ops/blank-buildable/cli.js --blueprint "$VIVREAL_REPOS/Vivreal_Site_Migrator/captures/<kit>/blueprint.json"` (from vivreal-hq) finds the dead keys a kit still seeds before anything is instantiated: an early check, not the gate.

**Where each mode runs it.** `/template`: on the template's demo site, instantiated on the Vivreal Content group, before the look's `site_templates` row is inserted (a look nobody can rebuild is not offered). `/migrate`: on the demo site the cutover creates, before its URL is shared or `--live` runs. An early census run over the local preview shim's `/tenant/siteDetails` answer, wrapped the same way, finds gaps sooner; it is never the proof. A renderer or site-loader publish runs the README's two-snapshot proof (the template demo sites and the live fleet), because both packages decide what an instantiated site holds.

## packages/site-loader: owned here, runs in prod

The package runs inside VR_Secure_API's `instantiateTemplateWorker` in production, pinned exactly; this skill owns it. **Read the version from `packages/site-loader/package.json` on `origin/master`, and the pin Secure actually runs from Secure's lockfile on its deployed line.** The line moves fast (several minors in a month), so a version quoted here is stale by the time you read it. Early release line, kept for its lessons:

- **0.2.0**, seeds pending integrations + stamps the products binding (`integrationProvider`), the mitigation the renderer doc points at for the unstamped-provider stripe fallback.
- **0.2.1**, tag-scoped collection dedup in `packages/site-loader/src/loader/seedCollections.js`, stops cross-site absorption on shared tenants (a new site adopting another site's collections on the same tenant DB); pinned by `test/seedCollectionsDedupe.test.js`. Highest-severity loader fix; multi-tenant correctness.
- **0.2.2**, object-level checkpoints (resume granularity collection → object), hoisted dedup GET, width-4 media pool.
- **0.2.3**, musician template #1 pipeline (schema + capabilities + tooling).
- **0.2.4**, `labels.capturePanel` added to the strict PageLabels blueprint schema (`packages/site-loader/src/blueprint/schema.js`), the bioPanel-precedent labels vehicle for the renderer's static `capture-panel` block (heading/subheading/body/buttonLabel/panelColor/image/imagePosition/anchor); the chrome-media walk re-stages the nested image slot generically. Plus `film-strip` + `postcard-strip` in `src/capability/composition.js`, NOTE the hand-lists: new layouts need a manual entry, not just a regen.
- Later lines: schema and capability-manifest updates riding each renderer wave, plus `carryDisabledBindings` (a disabled binding seeds a disabled block). Read `git log origin/master -- packages/site-loader` for the breakdown.
- **The loader seeds; it never syncs objects.** Once a capture's `load-state.json` marks a collection `published`, every later load skips it whole (`seedCollections.js:790` at `origin/master` `383b57f`). Binding edits (`displayAs`, `sectionConfig`, page order, hero, labels) reach the site on a reload; object edits (title, description, an item's image or icon) never do. Suspect this first when an object-level edit does not show. Clearing the record to force a re-seed reuses the group (the file's step 1 dedup) and posts its objects again, so you get duplicates, not replacements; edit the objects through the product or a reviewed one-shot (`vivreal-workflow:ops-one-shot`).
- **An unknown layout ships as `CardsLayout`, silently.** The loader never calls `checkRendererCompat`, and the renderer falls through `layoutMap[displayAs] ?? CardsLayout`, so a blueprint naming a layout the PUBLISHED renderer lacks passes every check. A strict enum fails the other way (`hero.variant` is a `z.enum` in `src/blueprint/schema.js`, so a missing literal rejects the whole blueprint with a refusal that reads like a renderer-version problem). Check against the published capability manifest.
- **`meta.sourceUrl` no longer reaches the HTML.** Templates emits `noindex` and NO canonical on a demo site (W25-12a, 2026-10-10); it used to canonical at `meta.sourceUrl`, which pointed re-skinned demos at their donor business. The loader still refuses a demo `meta.sourceUrl` whose host is not on the prospects allowlist (`packages/site-loader/src/loader/demoLifecycle.js`, refusal `source_url_not_allowed`; `vivreal.io` is always allowed), so a donor URL fails at load rather than reaching the record. A stale `captures/<name>/load-state.json` checkpoint sends `load.js` to UPDATE a site that no longer exists (`API error 400: {}`): move it aside. `captures/` is gitignored and the author build scripts `rm -rf` it, so port re-skin fixes into the `*.author.js` scripts.

**Single integration-capability source**: `src/capability/readIntegrations.js` and `capabilities/integrations.capability.json` are DELETED, replaced by a site-loader-owned snapshot, `packages/site-loader/scripts/sync-integration-capabilities.js` parses the portal's MANIFESTS map (comment-stripped, so disabled entries drop out) → `packages/site-loader/src/capability/integrations.{json,js}`; `isConnectableProvider` is the gate the agents use; `--check` exits non-zero on drift. Two real bugs closed: the old readdir glob emitted facebook TWICE (meta.json + facebook.json both declare id "facebook") and offered shopify, which is commented out of the portal MANIFESTS (cannot be connected), the migrator was scaffolding dead integration records. Re-synced 07-28 for LinkedIn CMA scopes + analytics.

## v7 to v7.2 kit and loader rules (migrator master at `afdb29f`)

- **Kit sample content holds no real phone, domain or brand anywhere,** including inside base64 data, `data:` URIs, percent-encoded strings and PDF streams: the kit guard decodes them, because a raw-string guard once missed dozens of phone numbers inside a menu PDF. A kit whose seedable copy names its own brand or town is refused (S9-D5). Brand-named contact headings become neutral, empty link fields are switched off rather than left dead, and a map embed with no address is removed.
- **One brand name across a kit's data and its copy.**
- **Kit copy never promises a confirmation email (v7.2).** Site sign-ups are one step, so "check your inbox to confirm" is gone from the kits.
- **A kit's sample time zones only reach demo sites.** VR_Secure_API strips page, opening-hours and section zones at a customer instantiation (`scrubKitZones`), so the customer's business zone governs. Do not rely on a kit zone for anything a customer sees.
- **site-loader's Repeats help** names the word the site repeats on and says repeats stop after the end date if one is set, matching the renderer's repeat-until rule. The prod worker runs the version VR_Secure_API's deployed tag pins (v2.22.6 pins this release); between releases that pin can lag master.
- **An empty binding can still draw its heading over an empty body** (a layout declaring `nullOnEmpty: false` keeps its section when the list is empty), so set `showHeader: false` on a kit binding that may seed nothing.
- **Kit sample dates are seeded on or after the seed date** (site-loader, S9-D2), so a new site never opens with an events list that is already over.

## Since `afdb29f` (read at `origin/master` `dfbfdd3`)

- **`collections[].bindExisting`** (#94, CLI only): the `_id` of a list that already exists in the same business, which this site's sections bind instead of seeding their own (sister sites sharing one tap list). Set in `blueprint.json` only (the agent part schema refuses it, and re-running assemble drops it); the loader verifies the list (same `groupID`, plain content list, `siteRole`, every field), and the delete sweeps spare a list another site binds (`packages/site-loader/README.md`, "Blueprint compatibility notes").
- **The four try kits** (salon, barber, taproom, live events; `docs/projects/industry-example-site-templates/`). Their PR, **#89, is MERGED (2026-10-22) although its title still says "HOLD, do not merge"**: the hold covered publishing at release step R1, not the merge. Read the merge state, never the title.
- **The published row files are committed** (PR-MIG, #96): `.gitignore` ignores `publish-out/*/*` but un-ignores `publish-out/*/site-templates.row.json`, so a fresh clone carries the 15 rows the portal picker test reads, and nothing else under `publish-out/`. A tracked file is skipped by `git check-ignore -v`; use `git check-ignore -v --no-index <path>` to see the rule. A new kit's row file is committed with the kit.

## Release B (read at `origin/master` `4bc1c45`, #101)

- **site-loader runs on zod 4 from 0.9.0**, and so does the root (`zod` `^4.6.7` in both `package.json` files, chromium-bidi's copy overridden to the same). The port holds zod 3's results on purpose: every `.default` is `.prefault` (zod 4's `.default` returns an unparsed shallow copy, so a defaulted brand lost its keys and a defaulted array was shared between parses), and `packages/site-loader/src/blueprint/zod3Compat.js` carries zod 3's url check (zod 4 trims) and its datetime pattern. A test that reads issue codes sees zod 4's (`invalid_value` for an enum miss). The prod worker runs whatever VR_Secure_API's deployed lockfile pins, which lags master until Secure moves its exact pin; read both before you say which loader a customer's instantiation ran.
- **Publish-time kit checks** in `commands/publish-template.js`, each with its own exit code: **6** refuses a page or redirect at an address the renderer reserves (`composition.reservedPageSlugs` in the capability manifest, the same list VR_Secure_API refuses at seed time; the suggested move is `<address>-info`, `src/publish/reservedAddresses.js`), and **7** refuses an item in an enabled map, embed or video band that carries none of the renderer's link fields (`src/publish/embedLinks.js`), because that band draws an empty frame on every new site.
- **The draft republish option.** `--row --allow-draft <templateId>` lets `--row` repoint the row of a HIDDEN (draft) kit, so a fixed blueprint can be republished before the look is unhidden. It must equal `--template-id` (`REFUSE_FLAGS` otherwise, `src/publish/publishArgs.js`), it never writes `status` (the compare-and-set holds the status as read and the read-back proves it unchanged), a row unhidden between the read and the write is `REFUSE_RACE`, and any status other than published or draft is still `REFUSE_NOT_PUBLISHED`.
- **A map band with no address hides** (owner, 2026-11-16, "No link, band hides"). Kits carry no map link (V7.54 stays whole): each affected kit's map collection is emptied while every band bound to it stays enabled, so the live site drops the band until the owner adds their own address, and Studio keeps it for them. A kit page that held only that band keeps the page with short "Getting here" copy (`tests/kit-pages-not-only-empty-bands.test.js` refuses a published kit page the loader would drop as empty).
- **Count kits from what ships, never from the authoring files** (release B, L-B-29). How many kits
  sell, or carry a feature, is read from the published registry rows the template picker reads (a
  hidden or draft row named as such), with the command and its output shown; an authoring overlay or
  a kit folder on master is not a shipped kit. A release B paper counted 8 selling kits from
  authoring overlays, its reviewer counted 11, and 7 shipped.
- **Fixed kits reach the picker only when republished.** A kit fixed on master stays as published in the registry row until its republish (release B's BR-34 for the kits these checks caught): a picker instantiation before that runs the OLD blueprint. Read the row's blueprint, never assume master is what a new site gets. The republish is staged by `vivreal-site-migrator:kit-stager` (an owner GO: new content-hash prefixes in the template store, the Studio pack, every object proven, the row move dry-run only), then the row move under its own GO.

## Release D (read at the approved head `1eeaa91e`, Vivreal_Site_Migrator #110)

Re-read at `origin/master` before you act on a row. Each rule is held by a committed test named here.
- **The kits pin the published engine** (KC-1): `@hillbombcreations/site-renderer` is pinned EXACTLY in the root
  devDependencies, and `tests/kit-pages-draw-on-day-one.test.js` measures the kits' served pages on that engine,
  refusing any other version, a range, a link or a changed dist byte. Move the pin, its lockfile entry and KC-1's
  recorded digest together in one PR. `npm ci` needs a token that reads the org's packages.
- **Every kit page draws on day one** (F815-K, F820): with every list treated as empty, a page with no words of its own
  fails KC-1 unless it is policy-shaped; a content or credits page keeps one short line from the kit, worded true
  with any mix of photos (no kit needs a visible photo credit; both photo licences need no attribution).
- **Every product page that can sell stores `addToCart`** (F655, `tests/kit-product-page-sells.test.js`, no kit exempt) (ships in release D; live once that step's deploy is proven):
  the standard product page draws its buy box only when the stored detail list names it.
- **Resale words are true** (F771, F772): a resale item carries no button label, and the related row's labels are
  the ones DS-24 chose (`tests/kit-resale-items-carry-no-button-label.test.js`, `kit-related-labels-are-true.test.js`).
- **Sample dates stay current** (F651, `tests/kit-dated-lists-meet-both-movers.test.js`): a kit's dated list must meet
  both movers, the seed worker (`sampleDates.js`, a list whose stored `type` is `events` or `schedule`) and the portal's
  try page (`rebaseSampleDates.ts`, an item with an ISO `start` or `startDate`, or a page that draws it as dates).
- **Venue facts are examples** (F740): every capacity or parking line in the venue kits starts "Example text."; the
  docs quote the test commands with the network guard's `--require` (F160).
- **Every browser a test or a capture opens is muted** (F703, P-mute-audio: `tests/browser-launches-are-muted.test.js`).
- **"Default-absent" is proven against live data** (L-D-22 (4)): a read-only count of live site documents holding the
  field, beside a known-present field as the control, then a hydrated Templates diff of a real site; authoring captures
  prove nothing about live sites.
- **The customer-site UI floor** (L-D-19; `PAGE-1TO1-PLAYBOOK.md` 5c, UI-F1 to UI-F8, and
  UI-F9, accessibility, measured by the UI rules core section 16, and `docs/template-flow.md`): a kit
  clears it on a hydrated page served by Templates, at seven widths, before any owner sees it; a fail is a DEFECT
  (`vivreal-portal-knowledge` `references/ui-rules.md` section 15).

## Release C (merged 2026-11-24; read at `origin/master` `535f3daa`, the merge of #103, site loader 0.10.0)

The merged tree equals the release C head `431fc5b` first read here, compared file by file with the GitHub compare API on 2026-11-24.

- **Site loader 0.10.0**: the seed plan's `examples` option (F539): `draft` seeds a new site's template examples as
  drafts with no publish date, honoured by the worker path and the CLI loader alike, reported beside the plan's report,
  never in it. VR_Secure_API's worker chooses it by its SSM lever (`vivreal-knowledge:vivreal-secure-api-knowledge`).
- **The create-only stamp belongs to Secure** (F570 PB-L1, PB-L2): the loader never sends `emptyPhotoBands`;
  VR_Secure_API's `createSites` stamps `'hide'` once, on a new customer site (never a demo tenant's), and a loader
  re-run never touches it. The older create-only rule for `lifecycleState` is unchanged.
- **Kit copy** (F373): every venue fact line starts with "Example text."; the four kits it moved are FL-10's republish.
  The kit favicon letters follow Secure's two-letter rule, from the shared letter mark table pinned by sha256 (I3).
- **The kit republish is stage, then rows** (FL-10, design `design-fl10-placement.md`): `vivreal-site-migrator:kit-stager`
  stages the changed kits (new prefixes nothing reads, `stage.json` with one PIN line per kit); the portal batch pins
  the staged hashes; the rows move in the deploy window, directly before the portal promote, under a row-move GO
  quoting the PIN lines (`--row --apply --expect "<PIN line>"`, main thread); a Migrator record commit then copies the
  rows into `publish-out/` and empties `PENDING_REPUBLISH`. The stager's gates accept the loader the worker runs when
  the rows move and a known earlier stable pin with its open pin move named (its definition, Hard gates 3 and step 1b).
- **No unit test reaches the network or real AWS** (F160).
- **A picker tile says what it shows** (FL-8, L-C-42). With examples seeded as drafts (F539), a new site's live address
  shows no sample lists while Studio shows them, so a tile shot from the live address looked empty and was misread as
  "the kit seeds no show". A tile reshoot states its basis (the site as Studio shows it, samples kept, owners'
  FL8-CHALKBOARD-A) and is shot from the local preview stack at the live blueprint
  (`commands/shoot-template-tile.js http://localhost:3000 ...`), never from the live address while examples are drafts.

## Release E kit traps (read at `origin/master` `383b57f`)

- **A check handed the publish object reads a copy** (L-E-48, #113). MIG-KIT-GATE (`src/kit/kitReadability.js`, run by
  `commands/publish-template.js` step 2c) converted pages with the loader's `convertPages`, which deletes
  `labels.content` in place, on the blueprint itself before step 4 hashed it, so the planned content hash and the
  upload lost the body of every content page in 10 kits. The gate now converts a clone, and
  `tests/kit-gate-reads-a-clone.test.js` holds the gate read-only and the planned hash equal to the capture's own
  (`computeContentHash`, `src/publish/canonical.js`). Any pre-publish check mutates nothing it was handed; the stager
  proves the planned hash equals the capture's (`vivreal-site-migrator:kit-stager`, step 2).
- **A kit's wordmark is one `<text>`** (L-E-58, DEFECT-K-1-D1, #114). VR_Secure_API makes an owner's logo with
  `rebrandWordmark` (`src/shared/kitIdentity.js`, `origin/stable` `8a3b3291`), which swaps only the first `<text>` and
  sizes the box by it, so Fernlowe's second `<text>` drew "Therapy" over every owner's name. The renderer floor, the
  blueprint hash and the worker checks all passed; only the picker build caught it.
  `tests/kit-wordmark-one-text.test.js` refuses a kit logo SVG with more than one `<text>`, and a kit publish check
  renders the logo with a long owner name (the `sites-coder` long-name fixture).

## Live-site restyle tooling (the third mode)

Restyling an ALREADY-LIVE site in place, neither `/migrate` nor `/template`: `scripts/pull-live-site.js`, `apply-restyle.js`, `restyle-live-site.js`, `restyles/_shared.js` + per-site `restyles/<site>.js` (+ `.media.json`), `upload-<site>-media.js`, `spruce-<site>-content.js` (placeholders: list `scripts/` and `scripts/restyles/` for the real per-site names). Runbook: `docs/projects/<restyle-project>/HANDOFF.md` + `FINDINGS.md` (list `docs/projects/` for the restyle runbook folder); also `docs/projects/industry-example-site-templates/live-ops-motel-saturn/{restyle-motel-saturn,revalidate-motel-saturn,add-upcoming-dates}.js`.

**Media promotion preflight/repair**: `scripts/repair-site-media.js` + a preflight in `apply-restyle.js`, pinned by `tests/restyle-media-preflight.test.js`, closes two silent preupload-promotion failures (VR_Secure_API side, marked fixed in the FINDINGS doc). `.claude/agents/cutover.md` + `studio-confirm.md` carry the new checks.

## PARITY STANDARD (the pass/fail bar)

**/migrate: 1:1 parity with the live site on DATA and STRUCTURE**, every page, section, item, field, media asset, link, and nav entry present, nothing invented. **Gaps are DEFECTS to resolve, not residuals to accept.** Styling is the ONE allowed divergence (Vivreal's design system may look *better*). **/template inverts it:** the same 1:1 discipline applied to DESIGN/LAYOUT, content is placeholder and the brand fictional by design. Never declare a page done from the crawl alone.

## Audit passes + the post-deploy gate

- **4A, live-DOM parity sweep (MANDATORY, first):** for EVERY page, Playwright-load the LIVE site, scroll top-to-bottom, extract a fingerprint (headings, `<video>` + CSS `background-image` srcs, iframes, image/form counts, nav, every external href), diff against the blueprint. Any delta is a defect, recover from the live DOM and re-dispatch the owning agent.
- **4B, local render vs live:** serve-preview shim on `127.0.0.1:8799` + Templates dev server (`dev:linked` for unpublished renderer work), screenshots at 1280 + 375 for home, a nested page, and each content-type page, compared against live. **`dev:linked` leaves a dev build of the renderer overlaid on Templates' installed package and never reverts it, and the version, `npm ls` and the lockfile all keep reading authentic, so a parity screenshot taken afterwards is evidence about unpublished renderer code, not about what a customer site will render (measured 2026-09-30: it went five days undetected and produced three wrong conclusions).** Revert with `node ../vivreal-site-renderer/scripts/dev-unlink.js` and confirm INSTALL with `node ../vivreal-site-renderer/scripts/dev-status.js` before you sign off a parity pass.
- **C, post-deploy live gate:** `verify-live.js` (above), run by the cutover agent after every load/cutover deploy.

## Gap policy (block / best-fit / partial)

- **`block`**, the Gate 1 default: assembly HALTS (exit 2) on any unresolved gap. The parity-run setting.
- **`best-fit`**, writes the blueprint with gaps recorded but exits 0 (partial-land); allowed ONLY with an explicit, per-gap user waiver. Never report best-fit coverage as faithful render. At assemble, `partial` is a friendly ALIAS for best-fit.
- `load.js` takes its own `--gap-policy block|partial` for seeding what's resolvable.

## Key heuristics (hard-won, verified live)

- **Static-crawl blind spots:** the crawl captures initial HTML, not the runtime DOM, it misses CSS-`background-image` media (hero videos, bio photos), lazy galleries, and JS-wired `href`s (press/gift-card/reserve/nav links). `--deep` recovers most; the 4A sweep is the backstop.
- **Platform-aware deep extraction:** detect the source platform and prefer its structured API over card scraping, WooCommerce `/wp-json/wc/store/v1/products`, Shopify `/products.json` (+ `capture.commerce` facets: variant sizes, option groups), Squarespace `?format=json`. Model `description` + `options` + `gallery` from day one; HTML-entity-decode names before matching.
- **Slug depth ≤ 2:** Templates routes only `[slug]` and `[slug]/[itemId]`, a 3+ segment source path preserved as a slug hard-404s even though it seeds fine. Flatten to a routable leaf and rewrite every nav/footer href.
- **⚠ Deep-slug 301s are applied by NOTHING** (`docs/seo-redirects-at-cutover.md` + the README banner): the blueprint's 301 map for slugs flattened past `MAX_SLUG_DEPTH` is computed but no component applies it, old URLs 404 once a site goes live. BLOCKING for the first cutover of any site with a non-empty redirects array.
- **Preview media descriptors carry a `name`** (`commands/serve-preview.js`), unblocks required-image object saves in the Studio harness (defect D-1).
- **`verify-live.js` browser-boundary rule:** it destructures `PROSE_BLOB_CHARS`/`SHARE` into the `page.evaluate` callback, closure vars don't cross the browser boundary; keep constants passed explicitly.
- **WordPress `-WxH` thumbnail normalization:** `src/capture/imageUrl.js` strips trailing `-WxH` from `/wp-content/uploads/` image URLs (sized thumbnails 404; originals always exist).
- **Probe-guessed routes lie on WordPress:** guessed paths (`/menu`, `/about`, …) resolve to the theme's 404 template with a 200, `deadPageFilter.js` drops them (probe-discovered pages ONLY; linked/sitemapped pages are never touched).
- **A re-assemble undoes an artifact-level fix.** `assemble-blueprint` regenerates the ledger, meta and contact fields from `capture.json`, so a fix made in `blueprint.json` is gone after the next assemble. Fix at the part level, or replay the fix after every assemble.
- **The loader drops empty-bound pages.** A generic-format page whose only bindings resolve to zero-object collections is dropped at load (`packages/site-loader/src/loader/convertBlocks.js` at `origin/master`, which logs `[loader] dropping N empty-bound page(s)`), mirroring the Templates empty-page guard. Authoring-time coverage does not predict which pages drop: read that log line, or replay the conversion against the staged artifact.
- **A rebranded sibling capture keeps the donor's `sourcePath` values,** so assemble reports its pages as dropped until they are bridged.
- **Check gaps against gate decisions before blaming the renderer.** An open gap needs an accepted `gateDecisions` entry (`packages/site-loader/src/loader/gaps.js`), and staged captures carry `gateDecisions: []`, so read a kit's open `gaps[]` against its decisions before reading a template-picker instantiation failure as a renderer bug.

## capabilities/CAPABILITIES.md: useful to ANY Vivreal agent

Generated (`npm run gen-capabilities`) machine-readable manifest of every renderer format, layout, and component (dispatchId, kind, required backing fields, tags), the authoritative answer to "can the renderer do X?". `capabilities/` now holds only `CAPABILITIES.md` + `collections.capability.json` + `renderer.capability.json` (integration providers moved to the site-loader snapshot, above). It reads the sibling renderer's **built dist**: a stale manifest surfaces FALSE gaps, so rebuild the renderer and regenerate before a run. Read the renderer version it is stamped with from the first lines of `CAPABILITIES.md`, and regenerate it only from the PUBLISHED tarball: a dev dist stamps a real version onto unpublished work and every freshness test still passes. The formats list includes `panorama` + `discography`; layouts include `media-carousel`, `spotlight-carousel`, `film-strip`, `postcard-strip`.

Also worth knowing: `docs/first-pass-fidelity.md` (live-fix ledger + migrator TODOs from real cutovers), `docs/standards/bakery-site-standard.md` (per-vertical quality bar layered ON TOP of parity), `docs/standards/leads-migrator-outreach-integration.md` (the Leads → Migrator → Outreach demo-site tie-in), plus the newer `docs/component-propagation-process.md`, `docs/fleet-release-train.md`, `docs/templates-composition-and-local-harness.md`, and `docs/seo-redirects-at-cutover.md`. Newer commands: `harness.js`, `studio.js`, `studio-env.js`, `qa-{art-direction,gate,live-parity,live-sweep}.js`, `regen-worker-manifest.js`, `validate-inventory.js`, `delete-site-content.js`. Env you'll hit: `VR_REPOS_ROOT`/`VR_RENDERER_REPO`/`VR_PORTAL_REPO`/`VR_SCHEMAS_REPO` (sibling-repo resolution), `CTX_SECRET`, `PORTAL_PREVIEW_URL`, `PORTAL_TOKEN_COOKIE`, `STUDIO_ADMIN_EMAIL`; runtime/cutover: `VR_GROUP_ID`, `VR_DB_KEY`, `VR_COGNITO_ID_TOKEN`, `VIVREAL_PREVIEW_UNOPTIMIZED`, `SITE_ID`, `API_KEY`, `NEXT_PUBLIC_CLIENT_API`, `NEXT_PUBLIC_SECURE_URL`, `NEXT_PUBLIC_CMS_URL`, `SITE_CACHE_TTL_SECONDS`.
