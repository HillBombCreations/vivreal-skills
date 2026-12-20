---
name: vivreal-sites
description: 'Use when reasoning about the Vivreal SITE PRODUCT, NOT the AWS deploy plumbing. Covers what a site IS (pages, sections, page formats like schedule/catalog/craft, though showcase/ecommerce are NOT format values, site values, navbar/footer chrome), the site lifecycle (demo→live cutover, noindex gate), the authoring model (Studio → composePage → renderer/Templates parity, live on Save, no Publish button), and what decides whether content appears (the publishDate storefront gate, product-filter ↔ enum binding). Triggers on: Vivreal site, customer site, page format, showcase, site values, navbar, footer, Studio, composePage, preview parity, publishDate gate, product filter binding, content not showing on site, pageConfigs, lifecycleState, demo site, publish a vivreal.io or help page, how do Vivreal sites work, add a page/section/format. Not this: the deploy pipeline is vivreal-site-deploy-pipeline, query rules vivreal-db, Templates code vivreal-templates-knowledge, the renderer vivreal-renderer-knowledge.'
---

# Vivreal Sites: Product: Data & Authoring Model

**Cross-repo flows, decisions and maps:** the vivreal-hq dev docs under `${VIVREAL_REPOS}/_wt/hq-main/docs/dev-docs/`, starting at `03-use-cases/U3-how-studio-works.md`, `03-use-cases/U16-serving-a-live-customer-site.md`; `npm run docs:route -- "site save"` from vivreal-hq names the rest. This skill and the repo's `CLAUDE.md` own the repo's internals.

Last synced: 2026-10-15 (Templates `origin/stable` at `c9cfdb0`, the v6 release)
Last extended: 2026-09-16 (Save to live on an ISR site depends on the stored Amplify buildSpec)

How a Vivreal customer site is **shaped, authored, and made to appear**, the product/data view. This is deliberately distinct from the AWS **deploy plumbing** (`vivreal-site-deploy-pipeline` = Step Functions, Amplify, Route53). Cross-link, don't duplicate. For query mechanics see `vivreal-db`; for the renderer package internals see `vivreal-renderer-knowledge`; for the customer-template repo see `vivreal-templates-knowledge`.

## The one-paragraph model

A **site** is a Mongo document (`sites` collection, in the group's tenant DB) holding **site values** (brand: colors, logo, name, social, contact + authored **navbar/footer chrome**) and a list of **pages**. Each page has a **format** (`schedule` / `catalog` / `craft` / `profile` / `location-hub` / `panorama` / `discography` / `pricing` / `recipes` / …, 29 live entries in `COMPOSE_FORMATS` on 2026-10-04 (Templates `src/app/[slug]/page.tsx:111`), so count the set rather than trusting this number; note `ecommerce` is a templateType not a format, the storefront format string is `products`, and `showcase` is not a format value either) and **pageConfigs/sections** that bind to the group's content collections. The deployed site (a per-site Amplify app building the shared Vivreal_Templates **`stable`** channel branch, per-customer branches are dead) fetches that doc + the bound content from **VR_Client_API** and renders it via the **`@hillbombcreations/site-renderer`** package. The portal **Studio** edits the same doc and previews it through the **same `composePage()`** the live site uses, so preview and live can't drift.

## The three areas (read the reference for the one you need)

- **Page formats + sections + how a site is structured** → `references/page-formats.md`
  (what `format` does, `pageConfigs[].format` drives layout NOT `templateType`, the section/binding model, how to add a page/format, the showcase product-filter binding rule.)
- **Site values + navbar/footer chrome** → `references/site-values.md`
  (what lives in site values, the Q3b authored navbar/footer overrides + lazy auto-derive, where they persist + the strict-mode subdoc trap.)
- **Authoring + Studio↔live parity + going live** → `references/authoring-and-parity.md`
  (Studio is the single surface, content goes live on **Save** (no Publish button), composePage preview parity seams, and the promote-stable release rollout.)
- **Detail pages: item addresses, who links where, what 404s on purpose** → `references/detail-pages.md`
  (the portal switch, `detailEligible`, `itemKeyField`, the renderer's served-collection and detail-wins rules, Templates' lookup and `linkedItems`, the item page summary.)
- **Publishing to vivreal.io and the help site** (a runner, a screenshot swap, a help batch) → `references/publishing-vivreal-io-and-help.md`
  (the CMS sorts `mediaKeys` and keys `mediaFields` by file name, `promoteMedia` re-encodes, `media_files` lives in the main database, band plus order for duplicate checks, the sitemap leaves out noindex pages, unwrap `/_next/image`.)

## Lifecycle + going live (know these before debugging "why isn't my edit/site visible")

- **Save → live is cache revalidation, not a rebuild.** A Studio Save fires VR_Secure_API's webhookDelivery Lambda at the built site's `/api/revalidate` (HMAC-signed `X-Vivreal-Signature`); the site invalidates `site:<SITE_ID>` / `collection:<refID>` / `integration:<type>` cache tags and the edit appears in seconds on the instance that received it. Rebuilds happen only on template RELEASES: the promote-stable workflow (manual `workflow_dispatch`, fast-forward `main`→`stable`, ancestry-guarded) rebuilds the whole fleet.
- **A save reaching every visitor needs a rebuild, and release B adds one.** A fresh compute instance serves the build's copy until the site is rebuilt, so a revalidation alone is not every visitor. Release B makes the saves that change what a site shows send `site.updated` (VR_Secure_API S-1 to S-7) and adds EventHandler's site rebuild sweeper, which builds a site a few minutes after its saves once it is on. Whether it is on is a live lever (in `shadow` it builds nothing; release B's pilot, BR-32, and fleet, BR-33, steps turn it on): read it before saying "a save reaches every visitor". `vivreal-knowledge:vivreal-eventhandler-knowledge` has the mechanism.
- **On an ISR site that only holds if the build and the runtime agree on `SITE_RENDER_MODE`.** If the site's stored Amplify buildSpec does not grep `SITE_RENDER_MODE` into `.env.production`, cached pages (home first) are built as ISR and never regenerate, so an owner's edit shows on every `no-store` page and never on home until a rebuild. Seen on vivreal.io; the same configuration was found and fixed on Example Diner and Example Comedy Club 2026-09-16. Diagnosis: `vivreal-templates-knowledge`, "ISR render mode".
- **Sites have a lifecycle: `lifecycleState: 'demo' | 'live'`** (+ `sourceUrl`), flat fields in the site doc's siteDetails values. Demo sites (pre-cutover migrations) are made un-indexable by the Templates `isDemoSite` gate, robots `Disallow: /`, empty sitemap, `noindex` and NO canonical (owner decision W25-12a, 2026-10-10; it used to canonical at `sourceUrl`, which pointed a re-skinned demo at its donor business), and can wear the renderer's DemoRibbon chrome (theme switcher + claim CTA). Cutover flips the flag and propagates via the revalidate webhook, no rebuild. Absent state ⇒ live/indexable (fail-safe).
- **Site chrome lives at the site document's TOP LEVEL, and the live site reads it from nowhere else** (Templates `bb44233`, 2026-09-29). The `siteDetails.values` copy is a stale mirror VR_Secure_API only preserves; before the fix, an owner's chrome edit never reached the live site. When a strip or popup is missing on a live site, check the top-level field first. Theme tokens, fonts, redirects, `lifecycleState` and analytics still come from `siteDetails.values`.
- **A direct DB write is invisible until something fires `site.updated`.** The Save path above starts at VR_Secure_API (`emitWebhookEvent('site.updated')` to the webhook-delivery queue); a script that writes Mongo directly skips it, so follow it with the same event (or one API page write). Never call `POST /api/revalidate` by hand: a hard tag invalidation broke `robots.txt` at the origin and CloudFront cached the 500 for the whole host (remedy: an Amplify RELEASE job on the same commit). A revalidation clears only the compute instance that received it, so after a BULK change rebuild the site rather than trusting tags.
- **An API-added page renders empty.** `POST /api/site/pages` stores no `blocks` (its validator accepts none), and Templates serves the route as a 200 with only nav and footer; Studio never hits this because it seeds `defaultBlocksForFormat` client-side. Follow an API add with a page update carrying explicit `blocks`, and check RENDERED markup.
- **`/privacy` and `/terms` 404 on a site that stores no policy page** (v6, owner 2026-10-14: no invented legal text); a stored policy page resolves like any other.
- **Shops (release B, live 2026-11-17).** Each shop has a sales tax switch, "Collect sales tax at checkout", off until its owner turns it on, and turned on only when Stripe Tax (or Square's catalog tax) is ready; checkout then asks the provider to add tax. A product with options and ONE stock number holds one shared count for every option, in the bag, at checkout and when an order is paid. The rules: `vivreal-knowledge:vivreal-product-rules`.
- **Help lives at vivreal.io/help** since the help move (FIN-A11, 2026-11-20): the help centre's own app (base path `/help`; `vivreal-templates-knowledge`, base path sites) serves it behind the vivreal.io front door, and help.vivreal.io forwards every address there with one redirect. Before the move help.vivreal.io served it and vivreal.io/help redirected there. Link, read and check help pages at vivreal.io/help; the portal's help links name it too.
- **A hosting change must not serve a site nobody asked to publish** (release E, L-E-46). Shared hosting serves a site
  from its row in the address register through a wildcard, so it also served rows the old model never gave an address:
  at S-29, 42 never-published sign-up sites went public (some with spam names, two showing the sign-up email), found by
  an owner's question, not by the design or its review. A hosting design lists what was NOT served before and keeps it
  unserved (serve only a site its owner asked to publish), and its review asks what newly answers. Hiding a row by a
  register state the resolver refuses also stops it publishing (AttachHost needs `active`), so such a hide needs a
  reopen path until the rule ships. The design checklist is `vivreal-principal:architect` self-check 20.
- **Live-site media is CloudFront-SIGNED** (`media.vivreal.io`; unsigned URLs 403; the signed-URL TTL defaults to 24 h and VR_Client_API signs at request time; JSON-LD/OG embeds strip the signature via `unsignMediaUrl`). Content must be read through the signed `currentFile.source`/`srcset` fields, never hand-built CDN URLs. Detail: `vivreal-templates-knowledge` + `vivreal-client-stack-knowledge`.

## Every page is buildable from Blank (owner rule)

An owner must be able to make every page a site holds again in Studio from a Blank page, and edit and customise it, on every template and every migrated site. A stored setting with no Studio control on its section is a defect even when the page renders perfectly. The proof reads the INSTANTIATED site, never a kit blueprint (Secure's `convertPages` reshapes pages at instantiation): the per-section census in vivreal-hq `packages/fleet-ops/blank-buildable` at 0 NOT BUILDABLE against the portal's reach v2 (`src/data/generated/blank-buildable-reach.json`, generated, never hand-edited), plus a Studio rebuild of each page from Blank. How to run it, and how to fix each kind of gap: `vivreal-migrator-knowledge`, "The Blank-buildable gate".

## The TWO rules that most often make content "not show up"

These bite constantly, know them even before opening a reference:

1. **publishDate storefront gate.** VR_Client_API hides any content where `publishDate` is null (draft), in the future (scheduled), **or stored as a string instead of a Date** (silently dropped by `$lte: new Date()` type-bracketing). "Created/edited in the portal but missing on the site" is almost always this. Check `publishDate` **type and value** first. A scripted collection-object update that OMITS `publishDate` unpublishes the item (the portal proxy sends `publishDate ?? null`), so a script always echoes the stored `publishDate` and `__v`. Config-like content (filters, schedule stops) MUST be stamped with a past `publishDate`; event dates live elsewhere (e.g. `objectValue.start`), never in `publishDate`. Full detail: `vivreal-db` + `references/page-formats.md`.
2. **Label-vs-value binding drift.** A free-text field that must equal a canonical machine value (e.g. the home Product Showcase `product-type` → `/products?f_productType=` filter) silently matches zero when an author types a display label ("Sweet Treats") instead of the stored value ("Sweets"). Studio's filter-bound enums fix this for new authoring; legacy free-text data can still drift. See `references/page-formats.md`.

Also: **an empty list infers nothing.** A CMS list field's row shape is inferred from stored data, so an EMPTY list renders the plain-string widget and the structured shape never forms; seed one row.

## Release D (read at its approved heads; the detail is in each repo's knowledge skill) (ships in release D; live once that step's deploy is proven)

- **Menus nest three deep** (F548, F626, engine 1.103.0): a phone menu draws the third level behind a 44 px Show, and
  Studio opens the branch being edited in its preview (`menuOpenPath`, Studio only; a live page is unchanged).
- **A section that draws its own words survives an empty list** (F814): eight layouts keep their words when their list
  has no published items; every other list-bound section still drops. A page whose lists hold only draft examples is
  hidden from the menu and the footer rather than answering a bare title (F815, Templates `getHiddenPaths`), and each
  kit's content pages keep one short line of their own (F815-K).
- **Seasonal products, the full version** (F749): out of season a product can stay shown with "Back on {date}", sells
  last, is not counted, and checkout names the line and when it is back.
- **Make a copy** (F785 to F792): items, lists, products, posts, emails, sections and pages can be copied, each copy
  starting safe (a draft, hidden, stock 0); orders, settings, menus, footers and whole sites are never copied.
- **Lines in the brand colour** (BRAND-FALLBACK, engine 1.103.3): a site that stores no border colour draws its lines
  in a soft tint of its brand colour, never a fixed grey.
- **No control row scrolls sideways** (OWNER-4, engine 1.103.3 and 1.103.4): what fits, plus More or a phone sheet.

## Release C (live 2026-11-24; read at the deployed lines each repo's knowledge skill names, where the detail is)

- **Examples as drafts** (F539): a new site's template examples can be seeded as drafts that show only in Studio's
  preview, by VR_Secure_API's SSM lever `<ssm-prefix>/site-examples/mode` (`draft` or `live`; anything else `live`).
  Studio tags them Example, and "Save as mine" or the drafts door turns one into the owner's own.
- **An empty photo band hides itself on a new site** (F570): VR_Secure_API stamps a new customer site
  `emptyPhotoBands: 'hide'`, and the site engine drops a list-bound photo band that would draw nothing on the live
  site, while Studio keeps it with the prompt "Hidden on your site until it has photos." Older sites are unchanged.
- **Nested menus, the riders** (F625, F627, F579): a page removal takes its links out of the menus and the footer
  (Studio and the AI connection alike), "Links to fix" lists the links a change left pointing nowhere, and the open
  Grouped list panel stays on screen.
- **Seasonal products** (F526): a Stripe or Square product can sell only between two dates (once, or every year), on
  the business's own clock; out of season it leaves the shop list and checkout refuses it.

## Companions / boundary

| Need | Skill |
|---|---|
| How a site gets BUILT + DEPLOYED on AWS (Step Functions, Amplify, Route53, promote-stable releases) | `vivreal-site-deploy-pipeline` |
| How a **Save → live** edit propagates to a built site (on-publish cache-revalidation webhook) | `vivreal-site-deploy-pipeline` |
| The renderer package (composePage, primitives, publishing it) | `vivreal-renderer-knowledge` |
| The customer-template repo (clientFetch, branch model) | `vivreal-templates-knowledge` |
| Safe Mongo queries against the `sites` / `collection_objects` collections | `vivreal-db` |
| The public API that serves site content (routes, frozenCheck, signed media) | `vivreal-client-stack-knowledge` |

Sources of truth: `${VIVREAL_REPOS}/Vivreal_Portal_Mobile/CLAUDE.md` (Studio preview parity, sites routes), `${VIVREAL_REPOS}/Vivreal_Templates/CLAUDE.md`, `${VIVREAL_REPOS}/vivreal-site-renderer/CLAUDE.md` + `docs/DESIGN_LANGUAGE.md`.
