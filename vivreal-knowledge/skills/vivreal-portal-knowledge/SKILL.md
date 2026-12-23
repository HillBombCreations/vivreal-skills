---
name: vivreal-portal-knowledge
description: 'Use when working in the Vivreal Portal (Vivreal_Portal_Mobile), a Next.js 16 App Router web app despite the name: proxy routes, the three-tier API client rule, backend upstreams, auth cookies, feature flags, PWA traps, offline honesty, SSR-safe patterns, the owners'' UI rules and test gates. Triggers on: portal, Vivreal_Portal_Mobile, proxy route, createAuthAxios, createProxyHandler, active_ctx, AuthContext, edge runtime, basePath /app, site analytics dashboard, social hub, AI FAB, agent drawer, UI rules, EditPlan, feature flags, Instagram inbox, reach-out console (formerly cold-call), demo-account claim flow, site template picker, Studio editor, Studio unsaved changes, dashboard insights, account deletion, e2e testing, coverage map.'
---

# Vivreal Portal (Vivreal_Portal_Mobile): knowledge digest

**Cross-repo flows, decisions and maps:** the vivreal-hq dev docs under `${VIVREAL_REPOS}/_wt/hq-main/docs/dev-docs/`, starting at `02-architecture/the-portal.md`; `npm run docs:route -- "portal proxy and context"` from vivreal-hq names the rest. This skill and the repo's `CLAUDE.md` own the repo's internals.

**Using this skill.** It is loaded into the caller's own context; there is no expert agent to dispatch. Cite file:line at the deploy line's SHA for anything you act on, and re-derive any count or roster from source before you rely on it.

Source of truth: `Vivreal_Portal_Mobile` `CLAUDE.md` (and the docs it links) at `origin/stable`.

Last synced: 2026-10-28 against `origin/stable` at `1017bcc` (tag v0.37.9; read `package.json` there or the served release JSON; per-skill baseline in vivreal-skills `scripts/skill-sources.json`)

A **Next.js 16 web app** (App Router, React 19, TS strict, Tailwind 4 + Radix), NOT React Native despite the folder name. Enterprise CMS management portal. **Read its version from `package.json` on `origin/stable`, or from the served release JSON endpoint read more than once, because one read can come back stale from an edge POP.** `basePath: '/app'`. For full depth (proxy-route snapshot, all gotchas), read `${VIVREAL_REPOS}/Vivreal_Portal_Mobile/CLAUDE.md` (refreshed 2026-10-01; route counts drift, filesystem is the reference). **Removed since the last sync:** the global AI assistant (FAB, drawer shell and `/agent` page deleted 2026-09-24 in `939c27ed`; only the Studio `LeftRail/AiRail.tsx` and the `AgentContext` it needs remain, see `vivreal-agent-knowledge`), the admin feature-flag console and the five admin analytics surfaces (deleted 2026-09-28, `5ac18a32` and `e9262ba7`; operator tooling is now `vivreal-hq/packages/admin-app`; the owner also decided 2026-09-28 to move the outreach CRM there, so check whether `(app)/outreach` still exists before working in it). **Added since:** `/bookings` (the owner's diary, paged from \"now\"), `/channels` (a per-connection approvals switch, a disconnect confirmation that says what it takes off the website, an admin can disconnect from the account card), the Socials screen's feed health (`live` / `paused` / `frozen`, read from the CMS fetch-health model; see `vivreal-social-sync`), held member posts shown as waiting for approval (v0.33.0, #422), \"download my photos and files\" (the CMS media export), and a domain registrant name, renewal switch and sign-up CSVs (v0.33.0, #421). 2026 surfaces still current: the **`/social` hub** (`src/app/(app)/social/`, account-health strip, cross-platform feed, upcoming-schedule timeline, batch-create composer), the **sites hub/manage split** (`/sites` list-only; `Sites/SiteManage/`, `SiteManageHeader`/`SiteManageTabs`/`SiteStatStrip`/`useLiveSite`/`panels/`, replaced the `SiteDetail` view machine; `SiteAvatar` adopts renderer `BrandMark`, never crop a site logo; `BuildProgress/` + `DeploymentStatusBadge` watch-progress checklist with monotonic stage ratchet), **billing lifecycle** (`billing/{cancel,pause,reactivate,release-scheduled-change,retention-discount}` routes), per-site analytics dashboard (`AnalyticsPanel`, now hosted by `SiteManage` tabs), Instagram comments-moderation + live DM inbox, dedicated IG/FB publish dialogs, Studio LeftRail editors (chrome/SEO/Reservation + `AiRail`, `SocialPanelEditor`, `DesignEditor`, `LooksSection`, `SetupChecklist`, `PageSettingsDrawer`), outreach reach-out console (`/outreach/cold-call` → `/outreach/reach-out`; channel SegmentedControl Calls/LinkedIn/Email), the template-kit picker (GA; read the renderer pin from `package.json` on `origin/stable`, `^1.81.0` at `:44` on 2026-10-04; the portal no longer declares `@hillbombcreations/schemas` at all, only `site-renderer` and `tier-quotas`), managed-domain transfer-in (`TransferDomainTab`/`TransferDomainDialog` + `sites/domain/bundle-status`), public demo-account claim flow (`(public)/claim/[token]`), 10-screen `CompanyProfileWizard`, unified `NotificationsPanel`, overage billing (`OverageBillingSection`/`SpendingCapSection`), commerce-category predicate (`COMMERCE_CATEGORIES` = `payments | ecommerce`, inert until Shopify registers; `facebook.json` manifest deleted, its Analytics tab is declared in `meta.json`).

## Portal UI rules: the owners' corrections (read before any UI work)

**Read the core, [references/ui-rules/core.md](references/ui-rules/core.md), and the topic file for
every kind of screen a change touches, in full, before any change an owner will see** (a screen, a
sheet, a card, a form, a page top, a word); [references/ui-rules.md](references/ui-rules.md) is the
index that says which topic holds which. Together they hold 85 rules in 14 themes
(and a 15th section, the UI floor every customer site clears, UI-F1 to UI-F9, and a 16th, accessibility on every screen, ACC-1 to ACC-13),
written from the owners' UI feedback record (vivreal-hq `docs/standards/portal-ui-feedback.md`),
their framing answers of 2026-11-19 and one later correction, each with the shared component to use (paths read at
`origin/stable` `9974e41b`) and the record's `UF-` ids. The ones caught most often:
- Shared components only: the `src/components/UI` form primitives (a guard fails a new bare
  `<input>`, `<select>` or `<textarea>`), `UI/select`, `SectionSwitcher` for page sections, the
  `PageContainer` and `PageBoard` page shell, `Card variant="tile"` with `Chip` and `StateChip`.
- A task window is a bottom sheet on a phone and a right-side sheet on a computer; a long sheet is
  `pinned` and scrolls only its body; the help mark sits beside the title at every width.
- Titles wrap to at most two lines, then "..."; names show as the owner typed them; every card in
  a list is the same shape; short paired controls (Show and Sort by) share one row at 390.
- After any save, the screen still scrolls and takes input, in the installed app at 390 first.
- Release D (ships in release D; live once that step's deploy is proven): every form field is `Field` or `FieldGroup` with a shared piece and no box class (the
  guards leave nothing to count); sheet content keeps a 16 or 24px side gutter; a tick sits centred
  on its label's first line; a show-or-hide section is one box (copy `EditorGroup`); no control row
  scrolls sideways or wraps into a tall stack.
- A rule marked as a gap has no shared component yet: do not hand-roll one; ask. A framing
  question no rule, record entry or approved plan settles: stop and report it to whoever
  dispatched you, who asks the owners; never guess.

## API layer: pick the right client

| Context | Tool | Why |
|---|---|---|
| Authenticated proxy calls (`/app/api/proxy/*`) | `createAuthAxios()` from `@/lib/api/axiosInstance` | Auto CSRF header, 401/419 → logout redirect, unwraps `{success,data}` envelope to `res.data` |
| Public calls to Main API | `publicAxios` | URL normalization + `X-App-Source`, no 401 redirect |
| S3 presigned uploads, service worker, AuthContext login | native `fetch()` | different domain / can't import axios / raw cookie control |

**Never** use native `fetch()` for proxy routes, only `createAuthAxios()` triggers the login redirect on 401/419. Multiple calls in one component → `useMemo(() => createAuthAxios(), [])`. Extract backend errors with `getApiError(err, fallback)` from `@/lib/api/auth/helpers`. Server components fetch via `serverFetchDirect()`.

## Proxy routes (edge runtime)

- **Do not quote a route count**, count `route.ts` files under `src/app/api/proxy/` when it matters. This line has carried two different stale splits already. All routes run `runtime: 'edge'` + `dynamic: 'force-dynamic'`, which IS still true of every one of them.
- Factory: `createProxyHandler()` (`_helpers/createProxyHandler.ts`) handles auth (`active_ctx` JWT verify), CSRF, body parse, upstream fetch, `{success,data,error}` envelope. A factory route is ~10-15 lines. **Classify factory-vs-manual by stripping comments FIRST and then looking for a `createProxyHandler(` CALL.** Both obvious shortcuts overcount: a naive name grep counts manual routes that name the factory in a doc comment explaining why they cannot use it, and the module-path import counts manual routes that import a single helper like `extractUpstreamError` from that module without calling the factory. `tests/unit/app/api/proxy/_helpers/manualRoutesForwardQuotaDetail.test.ts` pins it; run that spec rather than writing another classifier.
- The **manual routes** are cookie-setting (login, ssoLogin, user/refresh, switch-profile, group/create, group/join), httpOnly reads (billing/upgrade, group/billing, update-email), heavy transforms (collections/sites create+update), raw-header forwarding (`sites/instantiateTemplate`, TWO reasons: idempotency-key forwarding AND 402 structured-payload passthrough; the factory's `apiError()` coerces `error` to a string), **non-envelope responses** (`media/share-image`, streams tenant media bytes through the portal origin so the composer can build a `File`; `get-media` can't solve it because a signed CloudFront URL is still cross-origin; the factory always terminates in `apiSuccess()`), complex validation (calendar), third-party upstreams (tiktok-oembed), account self-serve deletion (`user/delete-account`, a 409's body carries the blocker list the UI renders, and the factory collapses any non-2xx into a bare `apiError(message, status)`, same reason `user/update-email` is manual), and the **public no-`active_ctx` exceptions** (outreach/book/[slug] ×3, outreach/studio-demo/visit, outreach/demo-link/[code], the studio-demo link resolver, GET-only so no CSRF either, marketing/sandbox-lead, claim/verify, claim/complete). Don't force these through the factory.
- Manual routes should unwrap upstream errors via the exported `extractUpstreamError()`/`extractUpstreamDetail()` from `_helpers/createProxyHandler` rather than a hand-rolled `data?.error` read, VR_Main_API sends bare-JSON-string error bodies, and a hand-rolled read against a string silently returns `undefined` (this was the exact bug that killed the login error branches in prod).
- Route churn since the last sync: NEW manual routes `outreach/demo-link/[code]` and `user/delete-account`; the `dash/insights`-era surface added a factory `dashboard-insights` proxy route feeding the dashboard's "Your week" sentences.
- Visitor IP: every route reads it through `clientAddress()` (`src/lib/auth/clientAddress.ts`, the only file allowed to read `X-Forwarded-For`, pinned by a structural test): `CloudFront-Viewer-Address` (port stripped), then the RIGHTMOST `X-Forwarded-For` entry, never `x-real-ip`; the claim/verify proxy injects the result as XFF so Main's per-IP limit is not collapsed to the Amplify egress IP. **Behind vivreal.io there are TWO CloudFront hops** (vivreal.io's own distribution, then Amplify's), so both of those headers, as the Amplify edge sees them, name the OUTER distribution's node, not the visitor. On 2026-11-13 portal v0.43.0's `signInContext.ts` passed that address to Main and Cognito, Cognito scored sign-ins from an AWS-owned range as High risk, and `SIGNIN_CONTEXT_KEY` was taken off the portal Amplify app (release decision W-SIGNIN-OFF). Read the viewer address from the header the outer distribution sets. The fix rides portal v0.43.1 (PENDING: no PR open on 2026-11-13; cite its PR once it lands), and the key goes back on only once that is proven. Until it lands, every per-address limit keyed on `clientAddress()` for vivreal.io traffic counts a CloudFront node, not a person.
- Helpers: `injectCtxParams()` sets `key` + `groupID` (CMS-shaped). For Secure-API endpoints whose Joi validator names the tenant key `dbKey` and rejects unknown params, use `p.set('dbKey', ctx.dbKey); p.set('groupID', ctx.groupID)` **instead of** `injectCtxParams()`, sending `key` alongside gets the request rejected as an unknown param (see `analytics/site-traffic` and `webhooks` routes, which do it manually and document why). **The same rule decides any NEW param:** Secure's `Joi.object().keys({...})` rejects unknown keys by default, so before a proxy sends a param "ahead of" a backend release, read that route's validator on the DEPLOYED release line (MCP #42 broke production this way); the backend ships the key optional first.
- FOUR upstreams: `NEXT_PUBLIC_CMS_URL` (`/tenant/*`), `NEXT_PUBLIC_SECURE_URL` (`/api/*`), `NEXT_PUBLIC_MAIN_API` (`/api/*`), `NEXT_PUBLIC_OUTREACH_URL` (`/proxy/outreach/*` routes, only the public and Studio-facing ones since v0.37; the CRM moved to vivreal-hq `packages/admin-app`).


## Release D (read at the approved head `2d2eb5f1`, `release-d/portal`; pending: ships in release D with step D14; live once that step's deploy is proven)

Written as the state after D14 (pending: live once that step's deploy is proven); re-read at `origin/stable` before you act on a row. A row that waits
on a later flip says so. The UI rules it adds are in `references/ui-rules.md`.

- **The switcher's businesses** (F182): `group/list` (`src/lib/auth/groupList.ts`) reads Secure
  `GET /api/groupInfo` for the verified requester and answers only the switcher's fields per business,
  keyed by the group `key`; `AuthContext` reconciles it at boot, so the switcher refreshes on load.
- **Activity** (F172): one owner sentence per entry, read only from what the entry stores
  (`src/lib/audit/activitySentences.ts`, 124 actions, `domain.paymentRetried` included); a staff
  operator is never named ("The Vivreal team").
- **Sign-in posts** (F728): `user/login` and `user/login/code` take `ssoLogin/business`'s check
  (`src/lib/auth/sameOriginJsonPost.ts`: `Sec-Fetch-Site: same-origin` or an exact `Origin`, and
  `content-type: application/json`), so a cross-site `text/plain` form is refused.
- **The tags leave the app** (F454, F752): `NEXT_PUBLIC_VIVREAL_APP_TAGS`
  (`src/lib/security/appTags.ts`): `kept` builds the old tags after Accept; `removed`, unset or empty
  builds none and takes the vendor sources out of the policy; any other value fails the build. F752's
  stricter script policy has its own build setting (`src/lib/security/appScriptPolicy.ts`), watched,
  then enforced. Which value is live waits on the flips (F454-3 to F454-5, F752's): read the branch's
  key names and the served policy, never assume.
- **Studio** (F548, F610, F648, F706, F719, F755): menus nest three deep, and `previewMenuPathFrom`
  (`src/lib/sites/previewMenuPath.ts`) reads the open branch from the preview's message for the
  renderer's `menuOpenPath`; one header per view (`usePanelViewHeading`); one before-Save sentence
  (`SaveBar.tsx`); a Design save sends only what it authors (`useSiteSave.ts`), so a stale tab never
  puts back other settings; the plan tag's words are a setting, "Words on the tag", blank meaning
  Most popular (`sectionConfigCopy.ts`); the preview runs the shop query locally with
  `holdShopControls` (`previewProductsOverrides.tsx`) and draws `seasonOut` (`previewProductBridge.ts`).
- **Add a page** (F194): two views in a phone sheet, a two-pane window with the live preview on a
  computer (QA-2); each type is a `PageTypeCard`; Copy a page is `CopyPageDialog`.
- **Make a copy** (F785 to F792): every door follows `src/lib/copy/makeACopy.ts`. Lists go through
  `collections/copy`, products and posts through `integrations/objects/copy`, each forwarding the
  client's `X-Idempotency-Key` to the CMS lease (one key per press, the same on its retry); offline,
  a copy is refused before the request, never queued; a copy starts safe (hidden, a draft, stock 0).
- **Lists** (F663): a list changed since it was read goes back to its dialog (`LIST_CHANGED`,
  `src/lib/errors/ownerMessage.ts`), and a late socket event never hands back an older copy.
- **Sites** (F682, F724, F750, F765): the Websites meter counts with the plan rule
  (`readPlanSiteCount`: a stopped first build frees its place); the Home tile and the site picker name
  `liveUpdateHeld`, `liveUpdateFailed`, `failedCapacity` (no room for a new site) and `notLive` (never
  served, `hasServed`); the gone-links takeover keeps its sentence for a role that cannot fix it.
- **The rebuild chip** (F724, F773 to F776): each state names its own mark (`stateChip.ts`: the check for `live`
  alone, a filled dot in progress, a hollow one for a held update); a state's words replace the visits figure on the
  Home tile; `useSiteRefresh` (`src/lib/sites/siteRefresh.ts`) is one timer re-armed from the last read on the
  monotonic clock, with a 30-minute window per episode, and a held time is re-rendered when it passes; a list read
  from saved session state is `[]` until hydration ends, with `loading` saying so, so the server render and the first
  browser render match (`useSubscribersSummary.ts`).
- **Selling** (F227, F711, F749, F783): a held domain purchase retries its payment through
  `sites/domain/order/retry-payment` (Secure `POST /api/domain/order/retry-payment`, `HeldOrderCard.tsx`);
  the Pickup reminders card on Sales (`PickupRemindersCard.tsx`) is drawn only when the fleet lever
  sends reminders for that business; "Set a season" for several products (`SeasonSheet.tsx`, the
  `integrations/season` proxy); a low-stock line judges each option by its own stored number, 0 out,
  never low (`renderProduct.tsx`).
- **Video** (F253): `media/video-conversions` reads the state of up to 20 stored videos (CMS
  `GET /tenant/media/videoConversions`) for the converting line under a video and "Getting ready" on
  a tile.
- **Upgrade moments** (UPG): `src/lib/upgrades/registry.ts` is the app's pinned copy of Secure's
  registry (id, scope, dismissal); audience, frequency, holdout and live state come from Secure's
  `GET /api/upgrades/active`, never the app. An email link's `from=<piece>.<version>` is taken out of
  the address at once and carried into checkout as `upgSource` (`emailLink.ts`).

## Release C (live 2026-11-24 as v0.47.0; read at the deployed `origin/stable` `429e1b00`)

The deployed tree equals the approved head `cf76b401` (#497) first read here except for the version stamps
(`package.json`, its lockfile, `public/release.json`), compared file by file with the GitHub compare API on 2026-11-24. The row-by-row record with its commits and tests is
`docs/release-c/build-c-por.md` there.

- **Sign-in with a trip** (F494, F191): `/api/sso/[provider]` starts Google and LinkedIn with a fresh `state` and a PKCE
  verifier in an httpOnly `__Host-vr_sso_<state>` cookie (`src/lib/auth/ssoTrip.ts`); `user/ssoLogin` refuses
  400 `ssoStateMismatch` before calling Main when the trip is missing or differs, and sends `codeVerifier`. A new
  sign-up may answer Main's `202 BUSINESS_NAME`; step 2 posts to `user/ssoLogin/business` (same-origin JSON only).
  Register is two steps (F191), and its two page steps go to Main by `fetch` with `keepalive` and `text/plain`
  (`src/lib/signupSteps.ts`, F469), the named exception to the three-tier rule. Rollback: the portal before Main.
- **Rate limits** (`src/proxy.ts` `RL_ROUTES`): `user/login/code` and `user/ssoLogin/business` join the sign-in
  routes, and the public pickup reminder routes are limited too; each public route also needs a `config.matcher`
  entry, only so the limiter runs.
- **The pickup page and the order sheet's reminder line** (F528): `/pickup` answers the reminder email's link through
  the manual public routes `pickup-reminder/lookup` and `/answer` (no `active_ctx`); the order sheet reads
  `integrations/orders/pickup-reminder` (factory). Its tab names Vivreal once (D-P10-1); "Already marked picked up"
  names the time on the shop's clock (D-P13-2).
- **Studio save** (F579, F563, F577, D-P2-2, D-P3-1): a page save sends `pageChanges`; a lost reply is confirmed by its
  `saveId` in Secure's `lastSave` or `recentSaves` before anything is resent; after a page save the draft takes the
  promoted photo key. The top bar counts the item editor and Cart too (D-P8-3, STUDIO-SAVE-ALL), Cart asks before
  leaving with an unsaved change (D-P6-2) with Studio's own leave prompt, and F590's "Updating your site" chip reads
  Secure's `fields=refresh` view.
- **The publishing control is a state machine** (part 37, the part 36 review's B1): every host refuses Schedule with no
  time ahead, and the picked schedule is the one saved (D-P7-6).
- **Sales**: the archive and the board's words (F540, F542, F543, F558: uniform order cards, a buyer name wraps to two
  lines on every card); per-option prices kept (F657: an item whose options keep their own prices edits them per
  option, one Price box never flattens them; on Square one price box per size); the type switch confirms before it
  clears options (D-P3-3, D-P4-2); seasonal products (F526, `SeasonField`, "Out of season"); Square payout cards
  (`shown`, `needs_reconnect`, `unavailable`); the checkout question (F381) and the newsletter switch (F557) on
  Stripe and Square; Square pickups get Ready (F593), and a Square order marked sent loses its undo at once (N11).
- **The switch latch** (F613): a business switch writes the new business for the next document and changes nothing in
  memory before the full load, so the page being left never re-reads its sites under the new cookie with the old
  business's site ids. **Stale build recovery** (F598): after a deploy, the old webpack runtime's TypeError reading
  `.call` off a module the new chunk no longer registers counts as a chunk failure: one reload per path per minute.
- **Channels: the health copy and the quiet look** (F621): a refused no-Page Facebook connect opens "Choose a Page on
  Facebook" (Try again, Contact support, Not now) instead of an error snackbar; an account waiting for a Page is its
  own kind (`accountNeedsPage`, `needs-page`), ordered after broken accounts, worded by one `attentionWords`, skipped by
  the feed roll-up, a finish card on Home (never "got disconnected"), and drawn in the quiet look on the Settings box,
  the Working row and the card badge.
- **Plans** (D-P1-3, PRO-FIRST): the free year card sits above the first plan card; where the plan cards stack or
  wrap, Pro goes first, marked "Recommended" only where Pro is an upgrade for the owner (Free and Basic), once the
  plan is read. At the site cap, Create my site opens the websites dialog (D-P1-4).
- **Shared UI added** (`references/ui-rules.md`, "Paths"): `IconLine` (TITLE-6, D-OWN-1), `SheetHeader` (F602, gap G4)
  and `SearchableSelect` (F601, gap G2, single pick). Toast actions are 44 px (part 35).
- **Next.js 16.4.5** (F430); **no unit test reaches the network** (F160); the replay kill switch (F565).

## Release B, v0.45.0 (live 2026-11-17, read at `origin/stable` `c96328ec4`)

- **The factory forwards an idempotency key only when told to.** `createProxyHandler({ forwardIdempotencyKey: true })` (`_helpers/createProxyHandler.ts:154`, default `false` at `:756`) forwards the client's `X-Idempotency-Key` namespaced server-side as `<groupID>:<route>:<key>` from the VERIFIED `active_ctx` (`:1048`); without the option the header is dropped. A new write route that the offline queue or a retry can repeat sets it (the queued-route table is pinned by `everyQueuedRouteForwardsItsKey.test.ts`), because the backend ledger's lookup is a bare id read on a shared tenant database and an un-namespaced key replays across tenants.
- **Sales product cards** (P-394b): each Sales product is the site engine's own `ProductCard` (exported from site-renderer 1.101.0, `vivreal-knowledge:vivreal-renderer-knowledge`) with its buy button off, drawn in the look of the business's one live site (the Studio preview's theme scope). The tile follows the shop page's storefront section setting: only `cutout` draws the cutout card, anything else the plain card.
- **Add stock** (P-391a to P-391c): in every Stripe and Square product's "..." sheet and on a sold-out or low-stock card, for an owner or admin on a shop that is not paused. +1, +5, +10 or a typed amount, then Add; "Set exact count instead" saves one row only if its count is still the one shown. The proxy `integrations/stock` PUTs to VR_CMS_API's `/tenant/integrationObjects/stock` with one `X-Idempotency-Key` per Add; a 409 `stockChanged` refreshes every row. A Shopify product shows its count read only. The shared count of a product priced per option reads as one count for every option (P-385a, P-385b).
- **A store product deletes from Studio's item editor** (P-403) through `integrations/objects/delete` with `{ objectId, type }`; a list item keeps `collectionObjects/delete` (whose CMS scope check looks only in collection objects, so a product used to answer 404).
- **The whole catalogue on Sales** (P-389a, P-389b): a payments provider's catalogue is read in pages up to a cap, then searched, filtered (Show) and sorted (Sort by) over it, 20 a page, with the true total; Show and Sort by live in the address.
- **The sales tax switches** (P-TAX1 to P-TAX3): "Collect sales tax at checkout" on a connected Stripe or Square shop's Settings board, for an owner or admin, reading the stored value through the same rule checkout uses, flipped optimistically and rolled back with the mapped words on any refusal. The proxies `group/integrations/stripe/tax` and `group/integrations/square/tax` PUT `{ on }` to VR_Secure_API.
- **The sign-in code screen** (P-SC1 to P-SC3): `user/login` passes Main's `202 { challenge: 'EMAIL_CODE', challengeId }` through with no cookie, and the manual route `user/login/code` sends `{ challengeId, code }` and, on a match, sets the session through the shared `finishPortalSignIn`. A wrong code stays on the step; an expired one returns to the password form. Whether a sign-in reaches the step is Main's sign-in code mode, read live, never assumed (`vivreal-knowledge:vivreal-main-api-knowledge`).
- **Help links** (PO-1 to PO-3): `HELP_ORIGIN` is `https://vivreal.io/help`, which serves the help centre since the help move (FIN-A11, 2026-11-20); old notifications to help.vivreal.io stay allowed and reach the same page, since that host forwards every address to vivreal.io/help with one redirect.
- Also: the site engine pin moved to 1.101.0 (read `package.json`); yearly plans' extra-usage words and cap floor (P-B1).

## Release B, v0.46.0 (release B's FIN-D8, 2026-11-19, read at `origin/stable` `9974e41b`; #496 merged at `dfdafbf3`)

- **The pickup steps on Sales** (F521, F522, F527) over VR_CMS_API's fulfil values: the labels To get ready, Ready for pickup, Picked up, To send and Sent, one next button per card (Ready for pickup, Mark as picked up, Mark as sent), each order opened by tapping its card (a sheet from the bottom on a phone, a panel on the right on a computer), every undo inside the order.
- **The AI connection on every plan, the portal half** (MCP-ALL Task P): Channels offers Connect on every plan, Allow access drops the plan name, and the plan cards say each plan's monthly AI agent actions, read from tier-quotas `mcpToolCalls`.
- **Studio sets what a search page searches** (F550): "What a search looks through" on a search page's layout section, one tick per part of an item (`src/lib/sites/lookupSearchFields.ts`); with none ticked, every item shows for every search. The renderer reads the first section that has a tick (`vivreal-knowledge:vivreal-renderer-knowledge`).
- **A help mark sits in a phone sheet's title row** (P-435, GO-B-PORTAL-FU8): below 768 px the Studio sheet, Add a page and the photo sheet a picture field opens draw the title, the help mark and the close on one row (`src/components/UI/sheet-title-row.ts`); a sheet with no help keeps its header, and nothing changes from 768.
- Also: Main's `tooManyCodes` words, "Too many codes. Wait a while and try again." (F482, `src/lib/auth/signInCode.ts`), and the throttled sign-up words (L-F367 b); Spending Caps can be switched off and saved (F473, F480); the closed-shop line on the Stripe board; an email-shaped username refused on its step (F545); app links that keep `/app` (F537).

## v0.37.2 to v0.37.9 (hotfixes on the v0.37 line, 2026-10-21 to 2026-10-27)

Each is a tag on `release/v0.37` promoted to `stable`; `git log --first-parent v0.37.1..v0.37.9` is the list.
- **v0.37.2** v7.2 walk fixes (#455). **v0.37.3** site-renderer 1.88.5 (#456). **v0.37.4** #460, integrating #457 (C1 publish state and the deployment watch), #458 (conversion flows) and #459 (the four try kits). **v0.37.5** discovery batch (#461).
- **v0.37.6** social pictures keep their own copy (#462), portal root-cause fixes F2 to F4 (#463), trusted billing customer (#465), and consent now grants `ad_storage` and `ad_user_data` so a Google Ads click attributes to a later sign-up.
- **v0.37.7** preview resolve timeout (#467). **v0.37.8** marketing measurement (#468).
- **v0.37.9** Studio mobile sheet (#476, #477), create-media reuse (#470), video preview (#475), sales delivery section (#473), "make another website" doors (#472), QA walk fixes (#469, #471, #474, #478).

## v7 and v7.1 (v0.37.0 and the v0.37.1 hotfix, live 2026-10-20)
- **The outreach CRM is gone from the portal (#450).** Its pages, components and every authenticated outreach proxy are deleted. What is left under `src/app/api/proxy/outreach/` is public or Studio-facing: `book/[slug]` (and its `slots`, `create` and shared `_forward.ts`), `demo-link/[code]`, `studio-demo/visit`, `studio-draft`, `studio-draft/[id]` and `studio-funnel`, plus `src/lib/studio/outreachDemo.ts`. The CRM lives in vivreal-hq `packages/admin-app` (`src/app/outreach/{pipeline,sequences,import,review}`, API routes `src/app/api/outreach/*`; `vivreal-knowledge:vivreal-admin-app-knowledge`). It is fixed forward there and never reverted into the portal.
- **A public review page** `src/app/(public)/preview/review/[code]/page.tsx` redeems an admin-minted review code with no sign-in, sets `robots` to keep it out of search, and runs no beacon, funnel or draft store. The framed preview shells live under `src/app/(studio-frame)/`.
- **"Clear the examples"** (`src/components/CollectionObjects/ClearExamples/index.tsx`): find the seeded examples, confirm with a count and the names, then delete each with `onlyIfExample: true` and the `updatedAt` that was read; the `collectionObjects/delete` proxy refuses one without the other. A 409 means the owner changed it and it is kept, a 404 means it was already gone, and any edit makes an item the owner's.
- **The Detail pages switch** clears `detailEligible` on the bindings that draw the named list and hides `itemKeyField` wherever it is declared (`src/lib/sites/sectionConfigControls.ts`). The model is `vivreal-knowledge:vivreal-sites` `references/detail-pages.md`.
- **`sites/update` requires only `mode`.** The name fields are sent only when the owner changed them, so a Studio save without a Business-info edit cannot rewrite the name.
- **Fonts are self-hosted with `next/font/local`** (`src/app/layout.tsx`, `src/app/(studio-frame)/layout.tsx`, the studio-demo layout). The const name IS the declared family, so it must not collide, case-insensitively, with a literal family loaded elsewhere.
- **There is no "Settings, Billing".** Settings' Business group holds **Business details** ("Name,
  team, usage and billing", which opens `/group`) and **Plan** (`/tier-select`); usage billing is the
  **Overage Billing** card on that Business page, with **Spending Caps** inside it (owners and admins,
  `src/components/Group/OverageBillingSection/`). Phone: More, then Business; computer: Everything
  else, then Business. Any copy or help that says "Settings, Billing" names a path the app does not
  have (release B help drafts, 2026-11-19).
- **The business time zone (v7.1).** Business details carries a time zone row (`src/components/Group/BusinessDetailsSection/BusinessTimeZoneRow.tsx`, who may change it in `src/lib/permissions/businessTimeZone.ts`), saved through the factory proxy `group/timezone` (PUT, `timezone` plus `expectedTimezone`, the zone last seen or `null`) to VR_Secure_API's compare-and-set. `use-auto-set-business-time-zone.ts` sets the browser's zone once per business per device when none is stored; a lost race keeps the stored zone. The Studio preview reads the site clock through `src/lib/sites/siteClockZone.ts` in the live site's order: the business zone, then the site's own legacy value, then the renderer's fallback, so preview and live agree.
- **Import copy (V7.221).** People an owner imports or adds are still asked to confirm by email; `src/components/Subscribers/importPeople.ts` words the result lines (what Main did about the confirmation email). Site sign-ups are one step and never reach this path.

## Auth

- `token` cookie (Cognito JWT) + `active_ctx` cookie (signed context JWT, HMAC-SHA256 via `verifyCtxEdge()`). `active_ctx` holds `groupID`, `dbKey`, `bucketname`, NOT `groupName`.
- `src/proxy.ts` (Next 16 renamed middleware) checks `token` presence → `/login`, rate-limits auth endpoints, including the public claim routes: `claim/verify` 30/15m, `claim/complete` 10/15m.
- `AuthContext` holds `user`, `groups`, `activeProfile`, `collections` + `collectionsByProfile`, `isHydrated`, `loading`, persisted to `localStorage` (`auth_*`), cross-tab synced. **There is NO `sitesByProfile`, `integrationsByProfile`, or `collectionPreviews`**, collections are the only per-profile entity cached; sites and integrations are fetched per page (a component needing the site list calls `GET /api/proxy/sites/get` itself, as `AgentDrawer`'s `SiteHandoffCard` does). Exposes `completeClaimAndLogin()` for the public demo-account claim flow (`(public)/claim/[token]`); the claim token is kept out of Sentry/Clarity/GA4.

## Conventions

- Server Components by default; `'use client'` only for interactivity. Feature pattern: `Client.tsx` / `Loader.tsx` / `Dialog.tsx`.
- **SSR-safe**: guard `window`/`document`. Respect `prefers-reduced-motion`.
- **Privacy masking** (`@/lib/privacy`): everything masked by default in Sentry Replay (and in Clarity while the app builds it; release D's F454 (ships in release D; live once that step's deploy is proven) takes Clarity out unless `NEXT_PUBLIC_VIVREAL_APP_TAGS` is `kept`). `{...privacyUnmask}` ONLY on static app chrome (nav labels, button text). **Never** unmask user/API data (collection names, group names, author info).
- Signed media via `/api/proxy/get-media`. Factory routes via `createProxyHandler()`. `get-media` is ALSO the read-time signer for inline RTE images, the rich-text editor stores S3 keys (`data-media-key`), never a signed `src`, and signs them here at render time (see Rich text editor below).

## Rich text editor (long text)

- **TipTap v3** (ProseMirror) wrapper at `src/components/Universal/LongTextEditor/`, `index.tsx` (`useEditor`), `capabilities.ts` (parity registry + `PALETTE`), `SlashMenu.tsx`, `extensions/slashCommand.ts`, `extensions/mediaImage.tsx`. Caps: bold/italic/underline/strike/code/highlight, text color (vetted 9-hex `PALETTE`), H1 to H3 (restrictable via `headingLevels` prop), lists, blockquote, hr, text-align, links, inline images, undo/redo, clear formatting. Paste hygiene strips `style`/`class`/`on*`; renders through the shared `.vr-rich` class (Tailwind `prose` deliberately removed) for 1:1 editor↔site rendering.
- **Sanitizer-parity contract** (`capabilities.ts`): the editor and `@hillbombcreations/site-renderer`'s `sanitizeHtml.ts` live in separate repos and can't share a module. `capabilities.ts` + `parity.test.ts` (`tests/unit/longtext-editor-parity.test.ts`) round-trip every exposed affordance through the real renderer sanitizer, **never expose an affordance whose `paritySafe` is false**. Flip it true only in the same change that widens the renderer allowlist + extends the parity test.
- **Inline images store an S3 KEY, not a signed src** (`extensions/mediaImage.tsx`): persists `<img data-media-key="…" alt="…">` (+ optional `data-width`/`data-align`); a React NodeView signs the key via `/api/proxy/get-media` at render time (~300s TTL, kept in component state only, never baked into stored HTML, which would 403 once the TTL lapses).
- **UX** (`index.tsx`): desktop = wrapping toolbar + BubbleMenu; mobile (<640px) = slim bar + BottomSheet Format sheet + SegmentedControl for align; plus a slash-command palette.
- **Studio mounts it**: `src/components/Sites/Studio/LeftRail/StaticContentEditor.tsx` (≈L14, L302 to 309) mounts `LongTextEditor` for the `body` (rich HTML) of seeded static-page objects; also `SchemaForm/SchemaComponents/longText.tsx` and the editor-lab parity page.

## AI agent + feature flags

- **The in-app agent is retired; AI is MCP only (owner 2026-10-07).** `agentActions` is `0` on every tier, so VR_Secure_API's `executeAgent` refuses. The FAB, drawer shell and `/agent` page are deleted (`939c27ed`); the Studio `AiRail`, `AgentContext` and `useAgentAccess()` (consumers render `null` unless `ready && hasAccess`: hide, never disable) survive in code but are not an owner surface. Do not read `agentActions: 0` as a gap to fix. In owner copy it is "an AI agent", never "assistant" and never a model name.
- Agent progress is the `agentProgress` socket event → `StatusTicker` (phrase-per-phase; no token streaming, the Lambda sits behind REST API Gateway, which buffers).
- EditPlan: hashing is **portal-only**, `baseDigest` is the request's `draftDigest.hash` echoed back verbatim; recomputing it JS-side permanently lights the staleness banner.
- Feature flags: read the `ALLOWED_FLAGS` array in VR_Secure_API `src/updateGroup/services/updateFeatureFlags.js` (and the Joi body in `src/updateGroup/scripts/validators.js`, which must stay in step) FIRST, at `origin/stable`. On 2026-10-28 (`0d955d8`) it holds four: `aiActionsEnabled`, `dashboardInsightsEnabled`, `navRedesignEnabled` and `studioPreviews` (an OFF switch for Studio previews, V7.215). Facebook comments GRADUATED on 2026-10-22: `facebookPageCommentsEnabled` is retired, every connect asks for the permissions, and a body still carrying the key is an unknown key and 400s. The nav flag itself was deleted from the portal 2026-09-23, keeping only a cookie escape hatch. Flags are operator-written from `vivreal-hq/packages/admin-app`, not from the portal. A feature behind an unset flag is the expected default, not a bug.
- **AI agent connect, Allow access (v6).** `src/app/(connect)/connect/authorize/client.tsx` says who is signed in ("You are signed in as") and lets the owner pick the business the AI agent starts in, from the MCP server's `businesses` list (a business is greyed and never pickable only when the server's plan gate refuses it; since VR-MCP-Server #64, live 2026-11-19, no plan is refused today). The Channels row decides Connect with the portal's OWN tier-quotas (`aiChannelVisible.ts`, `describeConnection`); since portal 0.46.0 its lock gives every plan Connect, and the plan cards say each plan's monthly AI agent actions. Google One Tap never auto-selects on the connect sign-in (`isConnectSignIn`, `src/lib/auth/freshSignIn.ts`), because whoever signs in is who the agent is connected as.

## Testing & gates

- **E2E (Playwright)**: logged-in specs authenticate with REAL HMAC-signed `active_ctx`/`user_ctx`/`csrf_token` cookies minted by `e2e/fixtures/ctx.ts`, the same primitives as `src/lib/signCtx`/`src/lib/csrf`, so `verifyCtxEdge()` and the CSRF check pass with zero source bypasses. Runs against a dedicated test dev server on `:3100` (isolated `.next-test` dist dir) with all backend URLs pointed at a mock upstream on `:4600` (`e2e/mock-upstream/`) that returns RAW upstream-shaped fixtures, the proxy still applies the `{success,data,error}` envelope.
- **Unit (Vitest)**: `tests/unit/**`, pure-logic-only (signCtx/csrf derivation, validators, `editPlan`/`catalog` helpers). Run via `npm test`.
- **Coverage map**: `e2e/coverage-map.json` + `scripts/check-coverage-map.mjs --strict` is a mechanical route→spec evidence gate, a new or changed proxy route needs a coverage-map entry or the gate fails.
- **Inventory**: `e2e/BASELINE.md` is the authoritative test/pass/annotation count, re-measure before quoting a number, never trust a remembered one. Full guide: `e2e/TESTING.md`.
- **Lint & gates**: repo-wide ESLint is 0 errors/0 warnings; `react-hooks/*` is scoped off `e2e/**` only (Playwright's `use(page)` false-positive). There is **no CI**, husky pre-commit (lint-staged + vitest + coverage-map) and pre-push (eslint 0/0 + tsc + vitest + coverage-map --strict + e2e smoke) are the only automated gates. **How the owner runs them:** no full e2e gate for a release (2026-10-10): the release-head check is eslint, both `tsc` passes and every unit file the release added or changed, and the local QA walks replace the confidence the full run gave. After one green full gate, fix-ups run only the specs that touch the diff with `--no-verify` (2026-10-06; `portal-coder` FOLLOWUP mode). PARALLEL portal coders push `--no-verify` and leave the one gate to INTEGRATE. Outside those modes, do not bypass the hooks. The smoke binds machine-wide ports 3100 and 4600, so two full gates at once fail each other's unrelated specs.
- **Rerun a failing list three ways before calling it yours:** the same list alone on the base, on the head, AND on `origin/stable`. Two sides say whether it is a regression; the third says whether it is yours at all.
- **`npm run kit:validate` proves a kit locally:** registration, the live view at both widths and a real Studio edit walk. It is a heavy run, so it counts toward the heavy-run limit (owner rule P-heavy-runs).
- **Every `<DndContext>` takes a stable `id`.** Without one, dnd-kit numbers its
  `DndDescribedBy-<n>` id from a module counter that the long-lived server and a fresh browser
  disagree on, so the page hydrates with a mismatch. `tests/unit/components/sites/dndContextStableIds.test.ts`
  enforces it (read at `origin/stable` `647b0c80d`); a new sortable list copied from an old one
  inherits whatever the old one did.
- **Never replace `window.WebSocket` in an e2e spec.** The dev server's HMR socket is built through it, so the page stops hydrating; stub at the app's own socket seam instead.
- **`--workers=1` makes the duplicate-page-tree flake MORE likely,** not less; the default worker count passes where a serial run fails.
- **`freeYearSurvivesToCheckout` times out under full-suite load.** Re-run it alone before blaming the diff.
- **Seed `localStorage` before any app document.** A `page.evaluate` seed on a live app page loses to the page's own persist effect; seed from the auth setup's landing on `public/release.json`, or with `addInitScript`.
- **Adding an ESLint rule:** warn mode is impossible (lint is 0 warnings), minimatch eats `[param]` route paths in a files glob, and a JSXText node starts on the previous line.

## Gotchas

- `void activeCtx` in `Resolved` server components is intentional, `<Suspense key={activeCtx}>` remounts on profile switch to force re-fetch.
- Most dashboard routes are `force-dynamic`, don't add caching.
- **A walk or test that counts network requests leaves out the service worker's own fetches** (release D, L-D-50). Playwright's `context.on('request')` also reports the portal worker's StaleWhileRevalidate fetches, so every cached read counted twice and a defect was filed against correct code. Count only `request.serviceWorker() === null`; blocking the worker alone was not enough in release D's harness (HARNESS-B3).
- **Studio's unsaved, Changed and put-back marks compare through one snapshot, and the baseline moves only on a done save** (release E, L-E-33; read at `origin/stable` `647b0c80`, v0.49.2). A heading switch's "on" stored as `undefined` is dropped by JSON (the try's carry lost the visitor's choice); stored as `{}`, a raw-JSON compare then reported a change that was not there. So `pagesDirty` compares `pagesSnapshot()` of both sides (`src/lib/sites/pagesSnapshot.ts`, an empty `sectionConfig` equals absent through `isEmptySectionConfig`), put back and the Changed marks read the same rule (`src/lib/studio/pathsDiffer.ts`), and a done save, the try Studio's draft save included, moves `savedPagesJson` to exactly what it sent (`src/components/Sites/Studio/StudioApp.tsx`). A new setting state must survive the JSON round trip, and a new mark compares through that snapshot, never raw JSON.
- Theme CSS vars inject client-side in `Providers` `useEffect` → brief flash on first load.
- The portal is **light-only**, there is no dark theme; a bare `dark:` utility is a bug (Tailwind v4 with no `@custom-variant dark` resolves it against the OS `prefers-color-scheme`, rendering dark styles on a permanently-light surface).
- **The installed app (PWA) is the main mobile view** (owner 2026-10-06): walk and capture standalone first, the 390 browser second; standalone-only defects (doubled safe-area insets) are invisible in the browser.
- **The app shell is `position: fixed`** (`APP_SHELL_ENABLED`, `src/components/AppChrome/index.tsx`), and a fixed element starts its own stacking context, so a `position: fixed` overlay rendered INSIDE the page sits under the header and tab bar whatever its z-index. Every overlay, drawer, sheet or wizard renders through `createPortal(..., document.body)` (Radix dialogs already do).
- **Offline honesty (v6).** A write the offline queue KEPT says so ("Not saved yet, kept on this device. We couldn't reach the server. It goes up as soon as you are back online.", `queuedWriteMessage` in `src/lib/offlineQueuedCopy.ts`, the one message source) and goes up when the owner is back online. Writes that would lose or duplicate data on replay (a first contact, starting the bookings list, setting filters up, a Studio section's backing list) REFUSE instead, before the request when the browser knows it is offline and after it when the queue kept it anyway, withdrawing the kept write (`src/lib/offline/refuseOfflineWrite.ts`).
- **`cn()` knows the portal type scale (v6).** tailwind-merge filed an unknown `text-*` class as a text COLOUR, so `cn("text-label", "text-primary-foreground")` dropped the size. `src/lib/utils.ts` adds a `portal-font-size` class group that conflicts only with itself; add a name to `PORTAL_FONT_SIZES` when `globals.css` adds one.
- `src/proxy.ts` short-circuits ALL `/api/proxy/` matcher paths right after rate limiting, the proactive `active_ctx` refresh must never run on a proxy request, since rewriting `active_ctx` mid-flight desyncs the CSRF token (`HMAC(CTX_SECRET, 'csrf:' + active_ctx)`). Don't add a proxy POST path to the matcher expecting refresh behavior.
- Manual proxy routes should unwrap upstream errors via the exported `extractUpstreamError()`/`extractUpstreamDetail()` from `_helpers/createProxyHandler` rather than a hand-rolled `data?.error` read, VR_Main_API sends bare-JSON-string error bodies, and that hand-rolled read is what silently killed the login error branches in prod.
- **The portal's `package.json` name is `vivreal-templates`,** so npm banners make a portal run look like a Templates run. Check the folder, not the banner.
- **Amplify refuses a build whose `.next` (less `.next/cache`) passes 230,686,720 bytes,** after a green compile; prod keeps the previous build. `amplify.yml` at `origin/stable` `647b0c80d` sweeps `*.map` files and `.next/trace` and prints `artifact bytes excluding cache:` in the job log, so read that line for headroom. Amplify builds with `NEXT_PRIVATE_STANDALONE=true`, so a local `next build` without it understates the artifact by the standalone `node_modules` copy; `outputFileTracingExcludes` in `next.config.ts` trims that copy.

## Deploy model: release train

**Portal push rule (owners, 2026-10-28).** A portal branch is pushed and opened as a PR as soon as its gates pass. The QA walk happens on the pushed PR head, before MERGE. Merge needs a passing review at the current head and an owner's QA-walk sign-off for that head; push needs neither.

`main` is an Amplify build canary with NO production traffic; prod is CloudFront `<vivreal-io-distribution-id>` (real id in vivreal-hq `docs/dev-docs/05-reference/aws-estate.md`) in front of the Amplify `stable` branch (the distribution is NOT CFN-managed), and in the promote order (CMS first, Secure second, portal last, each a dispatched promote; nothing ships without a dispatch) the portal is LAST. The shared model (cut, promote, backport as a patch) is in `vivreal-infra:vivreal-lambda` `references/deploy.md`; this repo's runbook is `docs/RELEASE.md`. Portal specifics: the cut writes a served `public/release.json` (`curl https://vivreal.io/app/release.json`, more than once, an edge POP can serve the previous release), and **Amplify autobuild fires only for never-built commits**, so a rollback or re-promote to an already-built commit repoints `stable` with NO build; also run `aws amplify start-job --app-id <portal-amplify-app-id> --branch-name stable --job-type RELEASE`.

## Before you report an absence

Load `vivreal-workflow:verification-discipline`: a zero is only evidence once the same query returns a known hit. On this repo the same shape hides behind a green test: `rendererVersionParity` skips with a warning when its sibling checkout is missing, so the gate is silently vacuous, and a fixture written from the client's assumption agrees with the client and not with production (the campaigns client once read an envelope the interceptor had already stripped).

## Lambda and MongoDB checklist (ported from the `portal` expert agent, 2026-10-20)

The expert agents are retired (2026-10-28), so the review checklist they used to carry lives
here. Query rules (tenant scoping, the mainDb `_id`
lookup, the `publishDate` and `archived` filters) live in `vivreal-knowledge:vivreal-db`, and
packaging and limits in `vivreal-infra:vivreal-lambda`; they are not repeated here.

### AWS Lambda best-practice alignment

- The portal runs on AWS Amplify Hosting compute behind CloudFront, not Vercel or Cloudflare. Proxy routes declared `runtime = 'edge'` still get the edge API surface (no Node-only APIs), whatever the host.
- However, the proxy routes call AWS Lambdas via the 4 backend URLs. AWS Lambda best-practice review of THE BACKENDS belongs to their digests (`vivreal-knowledge:vivreal-main-api-knowledge`, `vivreal-knowledge:vivreal-secure-api-knowledge`, `vivreal-knowledge:vivreal-cms-api-knowledge`, `vivreal-knowledge:vivreal-outreach-api-knowledge`); this digest covers the portal-side proxy contract.
- Proxy routes should reuse the upstream connection via global axios instance (no per-request agent allocation).
- Cold start of edge runtime: keep proxy handler dependencies minimal (no unused imports).
- Timeout: proxy routes have an edge runtime budget, long-running upstream calls should stream or chunk.

### MongoDB consistency & performance

- The portal does NOT talk to MongoDB directly. All DB access is via the backend APIs.

## Facts moved from the retired expert agent (2026-10-28)

- **X and Google Analytics are removed from the portal** (owner decision D-X, 2026-09-28): manifests, custom pages, previews and post cards deleted, not hidden, and X is gone from the terms and privacy pages (v0.33.0). Anything that derives "connected social platforms" must check `getManifest` as well as `isSocialPlatformKey`, or a retired provider's stored row reappears.
- **The group owner is not a role.** The owner's own `group.users[]` row can say `member`; `currentUserRole` resolves the owner by email first, which is what made account-card Disconnect and the approvals switch work for owners (v0.32.0). Any new role check must read `currentUserRole`, never re-derive it from `users[]`.
- **Ctx tokens are audience-bound and the cookie never leaves the portal (H6006/H6007, 2026-09-27).** `active_ctx`/`user_ctx` are minted for audience `portal` with a per-service key DERIVED from `CTX_SECRET` (`src/lib/ctxKeys`, `HMAC(CTX_SECRET, 'vivreal/ctx/v2/<audience>')`), and `verifyCtxEdge` requires `aud: 'portal'`. `createProxyHandler` resolves the upstream's audience from `baseUrl` (`src/lib/ctxAudience`, `resolveCtxAudience`) and mints a FRESH short-lived token for that one service (`FORWARDED_CTX_TTL_SECONDS`, never past the cookie's own `exp`); an upstream that maps to no audience is a loud 503 `upstream_audience_unmapped`. A manual route that forwards ctx must do the same through `signCtxEdge(payload, audience)`; forwarding the raw cookie is now an auth failure at every backend. Admin sessions are short.
- Edge runtime: no Node-only APIs in proxy routes (no `fs`, no `child_process`, no Node `Buffer` assumptions). Web Crypto IS available, `crypto.randomUUID()` and `crypto.subtle` work fine.
- Hydration: any `useAuth()` in app layout MUST use `useHydrated()` guard.
- The consolidated prod-bug punch list (portal + all backends) lives at `docs/projects/portal-frontend-testing-strategy/prod-bugs-found.md`.
- **`VIVREAL_REPOS` must be exported into the git hook's own shell.** `tests/unit/lib/sites/rendererVersionParity.test.ts` compares the portal lockfile against a SIBLING checkout on disk and skips with a warning when it is absent; without the variable it falls through to `${VIVREAL_REPOS}/Vivreal_Templates`, which is parked on an old branch, and reports a mismatch that is not real. Branch a parity worktree from the deployed line and confirm which branch it carries before trusting a green run.
- **Patch lockfiles surgically. Never `npm install` on Windows.** It prunes the optional wasm packages Linux needs (`@emnapi/core`, `@emnapi/runtime`) and leaves `npm ci` failing `EUSAGE`, which cascades into false test, type-check and build failures. The recipe (patch only the entry's `version`, `resolved` and `integrity`, compare the optional-dependency count before and after, then `npm ci`) is `vivreal-workflow:package-publisher`'s.
- **A stacked PR merged before its base is deleted lands in its base.** GitHub retargets a child to `main` only when its base branch is deleted, so merging a stack quickly can report every PR MERGED with only one reaching `main`. Retarget each child to `main` explicitly before merging it, or integrate the stack onto one branch.
- **`aria-disabled` is deliberate on the locked nav-tab switches, and Playwright will not click it.** The floor and ceiling switches carry `aria-disabled="true"` rather than `disabled` so a tap can still answer with the reason ("Keep at least 2. Turn another one on first."). Playwright's actionability check treats `aria-disabled` as "element is not enabled" and refuses, timing out after 5 s. **A test written the obvious way never presses a locked row, never sees the refusal, and passes while covering nothing**; drive those with a real dispatched click. (Walk 10 section 3.3.)
- **Deployed portal facts change weekly, so read them rather than quoting them:** the version from `package.json` on `origin/stable` or from the served release JSON (read more than once, an edge POP can serve the previous release), and the Amplify job from the Amplify console or CLI. Two durable facts that are not versioned: nav favourites are server backed, one `Vivreal.userpreferences` document keyed by the Cognito login email with **no groupID**, so the choice follows the person and not the group, and deleting the `nav_favorites` cookie plus the `nav_favorites_seeded` localStorage flag rebuilds both from the account. There is **no landing-page setting anywhere in the product**: the launch route hardcodes its destination, and the row that looks like a control is a description.
