---
name: vivreal-client-stack-knowledge
description: 'Use when working in the Vivreal public content-delivery stack: VR_Client_API (the public backend customer sites call for content and Stripe/Square checkout) and VR_Client_Auth (the Lambda authorizer validating per-group API keys), the ONLY backend pair on API-key auth, not Cognito. Covers the TWO CloudFront distributions (media.vivreal.io signed media vs the client.vivreal.io API edge cache), the /tenant/* + /sites/:siteId routes, payments-provider resolution, tier→database mapping, signed srcset derivatives, frozenCheck (a paused group is read only, not dark), the Site MCP allowlist, and the publishDate gate. Triggers on: VR_Client_API, VR_Client_Auth, client authorizer, signed URL, CloudFront, edge cache, client.vivreal.io, CDN cache, frozenCheck, API key auth, tier database mapping, frozen group, publishDate gate, Square checkout, site MCP, stale or missing content on live site. Source of truth: `VR_Client_API` and `VR_Client_Auth` `CLAUDE.md` (and the docs it links) at `origin/stable`.'
---

# VR_Client_API + VR_Client_Auth: knowledge digest

**Cross-repo flows, decisions and maps:** the vivreal-hq dev docs under `${VIVREAL_REPOS}/_wt/hq-main/docs/dev-docs/`, starting at `03-use-cases/U16-serving-a-live-customer-site.md`, `05-reference/edge-and-rate-limiting.md`; `npm run docs:route -- "client read path"` from vivreal-hq names the rest. This skill and the repo's `CLAUDE.md` own the repo's internals.

**Using this skill.** It is loaded into the caller's own context; there is no expert agent to dispatch. Cite file:line at the deploy line's SHA for anything you act on, and re-derive any count or roster from source before you rely on it.

Source of truth: `VR_Client_API` and `VR_Client_Auth` `CLAUDE.md` (and the docs it links) at `origin/stable`.

Last synced: 2026-10-28 against VR_Client_API `origin/stable` at `221675b` (tag v2.17.6; read the tag; per-skill baseline in vivreal-skills `scripts/skill-sources.json`)

The **public content-delivery stack**: deployed customer sites (Vivreal_Templates) call `VR_Client_API` to fetch content + run Stripe/Square checkout + send emails, and every request first passes `VR_Client_Auth`, a tiny custom Lambda authorizer that validates the group's API key and injects tenant context. **This pair is the only Vivreal backend using API-key auth (not Cognito).** Read `${VIVREAL_REPOS}/VR_Client_API/CLAUDE.md` and `${VIVREAL_REPOS}/VR_Client_Auth/CLAUDE.md` for depth, VR_Client_API's CLAUDE.md was refreshed 2026-10-03 and documents both CloudFront distributions, the frozen allowlist and the delivery-quote route.

## TWO CloudFront distributions: never conflate them

1. **Media CDN, `media.vivreal.io`** (existing). Serves **signed media URLs** for S3 media (images/video). Everything in the "Media" section below. `CDN_BASE_URL` env unchanged.
2. **API edge cache, `client.vivreal.io`** (NEW, W10). An `AWS::CloudFront::Distribution` in `sam-template.yaml` **in front of the API itself** (regional API Gateway origin), caching the deterministic published-content GETs for 60s. It caches API *responses*; it signs nothing.

"CDN behavior" questions must first establish WHICH distribution: blurry/missing/403 media → media CDN; stale-after-publish content, cache-hit-rate, or edge-TTL questions → API edge cache.

### The API edge cache (`client.vivreal.io`) in detail

- **Cache behaviors ONLY on the 3 content GETs**, `getCollectionObjects`, `getIntegrationObjects`, `getSiteDetails`, plus `/sites/*/feeds/schedule.ics`. The **default behavior is Managed-CachingDisabled**, so `/tenant/preview`, all POSTs (checkout, coupons, emails), and the MCP descriptors always reach origin.
- Custom `ContentCachePolicy`: cache key = **Authorization + Origin headers** (the per-tenant API key in the key prevents cross-tenant bleed), ALL query strings, no cookies; TTL Min 0 / Default 60 / Max 60; gzip + brotli.
- Custom `ContentOriginRequestPolicy`: forwards Authorization + Origin + the two CORS-preflight headers + all query strings. **Host is deliberately NOT forwarded**, CloudFront must send the execute-api hostname; tenancy resolves from Authorization, not Host.
- The three content GET controllers now send `Cache-Control: public, s-maxage=60, max-age=0` (was `private, max-age=60`) so the shared cache may store responses while browsers still revalidate.
- `CustomErrorResponses` set error-caching min TTL 0 for 4xx/5xx, transient errors are never cached-and-replayed; 402 is not a CloudFront-cacheable status anyway.
- Domain: `client.vivreal.io` alias + **us-east-1** ACM cert, gated by the optional `AcmCertificateArn` param (`HasCustomDomain` condition). Prod passes the `*.vivreal.io` wildcard ARN; DEV stays on `*.cloudfront.net`. **Route53 cutover DONE 2026-07-21**, `client.vivreal.io`'s A-alias points at the distribution and live traffic serves through CloudFront (verify with `Via`/`X-Cache` headers).
- Observability: `ClientApiCloudFrontLogsBucket` (locked-down, SSE, 90-day expiry), a `MonitoringSubscription` (CacheHitRate), a CloudWatch dashboard, and Throttles / ConcurrentExecutions (135) / Duration-p95 alarms behind the optional `AlarmNotificationArn` param.
- Per-tenant CDN byte metering off the edge logs (feeding `group.cdnUsage.totalBytes`) is a W11 TODO.

---

## VR_Client_Auth: the API-key authorizer (the front door)

A tiny, focused **custom Lambda authorizer** in front of VR_Client_API. Its only job: validate the incoming API key and return an IAM Allow/Deny policy + tenant context.

- **Input:** `event.authorizationToken` (raw API key from the `Authorization` header, **no `Bearer` prefix**) + `event.methodArn`.
- **Logic:** no token → Deny. Else connect to mainDb `Vivreal`, `groups.findOne({ apiKey: token })`. Found → Allow + context. Not found / any exception → **Deny (fail closed)**.
- **Allow context injected** downstream into VR_Client_API (read via `req.apiGateway.event.requestContext.authorizer`): `{ database, bucketName, groupID, groupName, frozen }`.

### Database routing: the decision is made at the edge, from the STORED placement

The authorizer calls `resolvePlacement(foundGroup)` and **fails closed** when the group carries no routable placement. There are no tier branches and no fallback: a missing placement is a denial, not a guess.

| What the authorizer reads | What it injects as `database` |
|---|---|
| any tier | **the STORED `group.dbKey`** |
| there is no second row | The authorizer calls `resolvePlacement(foundGroup)` and **fails closed** when the group carries no routable placement. It does not map a tier to a database. The ladder it replaced was dangerous rather than untidy: a tier change silently re-pointed a live group at a different database, and it carried a casing defect on an unconstrained `tier` string |

The ladder that preceded it had a divergence between its own branches, which is the argument for having exactly one implementation rather than a tidier ladder. **VR_Client_API derives nothing** and takes the database it is handed, so a wrong value upstream becomes a wrong tenant downstream with nothing in between to catch it.

### Authorizer oddities / gotchas

- **Serverless Framework, not SAM**, the only Vivreal backend that is. Infra changes go in `serverless.yml`. (See `vivreal-lambda` for the deploy-outlier list.)
- **Node.js 24.x** (`serverless.yml:35`, live 2026-11-19, merge `04a57c43`), like every other backend, and its one role carries the workload permissions boundary. The pinned Serverless Framework version's runtime enum predates 22 and 24 and prints a warning; do not "fix" it by reverting the runtime (the comment above that line records why).
- **No content route answers without a site key**, so a deploy of this authorizer is never proven by one anonymous GET (release B FIN-D3). Prove it with real traffic: the authorizer's invocations and errors after its first `INIT_START` on the new code, and VR_Client_API's 4XX and 5XX counts over the same minutes beside the same window a week before (`vivreal-infra:vivreal-deploy-proof`).
- **Authorizer result cache = 60 seconds**, set as SAM `Identity.ReauthorizeEvery` in VR_Client_API's `sam-template.yaml` (about :248-262). The old "1 second" was written with API Gateway property spellings the SAM transform ignored, so the live authorizer ran API Gateway's 300 s default until 2026-08-18. 60, not 300, because the authorizer Denies on any exception and API Gateway caches the Deny too.
- **290s timeout**, intentionally long to survive cold-start + slow DB connect without auth failures.
- Fails closed: any DB error → Deny. MongoDB connection pooled (`readyState === 1` check). All logic in `index.js`; `groupSchema.js` mirrors the group doc; `scripts/db.js` is the pooled singleton.
- 2026-07: `@hillbombcreations/schemas` bumped to ^1.27.0; secrets moved to `<secret-prefix>/client-auth` (Secrets Manager + SSM). NOT housekeeping-only, the sticky-dbKey authorizer change above shipped this cycle.
- **API Gateway stringifies the authorizer context it injects**, a boolean `frozen: false` reaches VR_Client_API as the string `"false"` (truthy!). Any consumer of context booleans must compare `=== true || === 'true'` (see frozenCheck below).

---

## VR_Client_API: the public content backend

The public content-delivery API. Single monolith Lambda, Express + serverless-express (Node 24 since v2.24.0, 2026-11-19; arm64), SAM, with `@hillbombcreations/schemas` (read the pin from `package.json`). **API-key auth (not Cognito)** via VR_Client_Auth above. Reads tenant context from `req.apiGateway.event.requestContext.authorizer`, `database` / `groupID` / `groupName` / `bucketName` / `frozen`. Reserved concurrency **100** (`sam-template.yaml:398`; dropped from 150 in #81 on 2026-09-21 to size against the 500-connection Atlas cap of the M0 tier it ran on then (history: the cluster has been on M10, 1,500 per node, since 2026-10-17), with the concurrency alarm recalibrated at `:1144`); API GW throttle 50 rps / 100 burst. Secrets Phase 2: env resolves from `<secret-prefix>/client-api` + `<secret-prefix>/core` + SSM. (X-Ray is retired, Sentry only.)

### Routes: 9 `/tenant/*` + 5 `/sites/:siteId/*`: all behind `frozenCheck`

Tenant: `GET collectionObjects` (published only), `GET integrationObjects`, `GET siteDetails`, `GET preview` (bypasses publishDate), `POST createCheckoutSession` (dispatches Stripe or Square, see below), `POST validateCoupon`, `POST definedCollectionObject`, `POST sendContactEmail`, `POST sendOrderPlacedEmail`. Sites: the **Site MCP** (descriptor + `llms.txt` + MCP RPC, DynamoDB rate-limited via `SITE_MCP_RATE_LIMIT_TABLE`; its purchase tools such as `initiate_purchase` are wired, not pending) + `feeds/schedule.ics` + `POST /sites/:siteId/delivery-quote`. **The Site MCP read tools return an ALLOWLIST of public fields** (v2.14.1, #110, 2026-10-04): before it, `list_content`/`get_content`/`list_products`/`get_product` handed any caller each item's author name and email, groupID and approval fields. v2.15.0 (#111) made `initiate_purchase` resolve the real Stripe price id and the real site origin (vivreal-hq `docs/projects/shipped-ledger.md`, 2026-10-04 00:21Z and 05:10Z).

`sendContactEmail`'s `contactEmail` is OPTIONAL since v2.15.0 (#112): Vivreal_Templates now resolves the recipient from the site and omits it when the site has none, and a required field had turned those submissions into 400s that were never stored. Every content GET also returns a `richTextImageUrls` `{key: signedUrl}` map (always present, `{}` when empty) so inline rich-text images resolve on a live site.

> **Resolved:** `/tenant/validateCoupon` now has its API Gateway event (`sam-template.yaml:615-643`, whose comment records the live 403 it fixed), and `test/gatewayRouteParity.test.js` keeps Express and the gateway in step. `validateCoupon` is also PROVIDER-GATED (H29): it refuses any non-Stripe provider first, because a Square storefront was shown a valid discount and then charged full price (Client CLAUDE.md:340). (The template does carry an OPTIONS-only `/{proxy+}` event for CORS preflight; it does NOT rescue missing per-route events.)

### Payments-provider resolution (Stripe | Square)

`POST /tenant/createCheckoutSession` → `checkoutDispatch.js` → `resolvePaymentsProvider(groupID)` (reads mainDb `groups` `$elemMatch {type ∈ [stripe,square], active:true}`) → `'stripe'`/`null` delegates byte-untouched to the Stripe path (customer's OWN key); `'square'` → `resolveSquareKey(groupID)` → per-line `resolveSquareVariant` (matches `objectValue.variationId` on square `integrationObjects`; out-of-stock → 409 fail-closed) → `createSquareCheckoutSession()` via Square **CreatePaymentLink**, order-level `FIXED_AMOUNT`/`LINE_ITEM` discounts (exact integer subtraction, never per-unit rounding), `deriveIdempotencyKey` = SHA-256 over sorted priced lines.

`resolveSquareKey` gates (fail-closed → null): (1) token ONLY from an `accounts[]` entry with `scope:'group' && status:'active'` (never root fields, disconnected-root orphan trap); (2) token decrypted via `decryptSecret`/`ENCRYPTION_KEY`. The **Square kill switch is RETIRED**: the `featureFlags.squareStorefront` gate was removed from `resolveSquareKey` and `featureFlags` dropped from its projection; `.lean()` stays as a perf choice, no longer load-bearing. WARNING preserved: the flag's polarity was INVERTED (absent = ON; only an explicit `false` disabled checkout), verified no prod group sat at `false` before removal. `squareTokenGuard`: >2 days to expiry → no-op; ≤2 days → fire-and-forget refresh; expired → sync `RequestResponse` invoke (4s abort) of **VR_Secure_API's `squareRefreshOne` Lambda** via `SQUARE_REFRESH_ONE_FUNCTION_ARN` (scoped `lambda:InvokeFunction` IAM).

### Publish gate: the "content not showing" cause

`GET /tenant/collectionObjects` returns only `publishDate <= now && !archived`. So missing content = `publishDate` is null (draft), in the future (scheduled), or stored as a **string instead of a Date** (silently dropped by the `$lte: new Date()` filter, type bracketing). Check `publishDate` type + value first. `preview` bypasses this gate. (Full rules: `vivreal-db`; the site-product/authoring angle: `vivreal-sites`.)

### Media: the media CDN (distribution 1): signed URLs only

Media served via `media.vivreal.io` with signed URLs (unsigned → 403), this is the **media** distribution, not the `client.vivreal.io` API edge cache. `buildMediaUrl.js` builds the URL, `signCloudFrontUrl.js` signs with the CloudFront key pair (`CLOUDFRONT_SIGNING_KEY_PAIR_ID` from SSM; `CLOUDFRONT_SIGNING_PRIVATE_KEY` from Secrets Manager `<secret-prefix>/client-api`, must be an RSA **private** key; public key → falls back to unsigned). `SignedUrlTtlSeconds` now defaults to **86400 (~24h)**, matching the live CI override, the old 300s default silently made non-CI deploys inert; wired to `CLOUDFRONT_SIGNED_URL_TTL_SECONDS`, decoupling signed-link TTL from cache length. The signed URL lands in `currentFile.source` on each media field, templates use it directly. Never build CDN URLs manually. **Signed srcset:** `resolveMediaUrl.js` returns `{name, source, srcset?}`, `buildSrcset` signs `${key}.${w}.${ext}` for widths `[320, 640, 1280]` (must match VR_CMS_API's `generateImageDerivatives.js`, which also writes a clamped source-resolution top rung for sources between ladder widths), emitted on collectionObjects/integrationObjects/preview/siteDetails read paths; files without derivatives degrade to `source` only. **Descriptor signing extended (2026-07):** `processSiteDetails.js` now signs previously-unsigned slots, `cta.{backgroundImage,backgroundVideo}`, media descriptors nested anywhere in `blocks[].config` (depth-bounded, cycle-safe walk), navigation `menuItems` + footer chrome media, `hero.background.slides[].{image,video,poster}` (carousel masthead, slide images stored as bare `{key,name,type}` descriptors never got `currentFile.source`, so live mastheads rendered words-only while local preview looked fine), and the top-level `emailPopup` image (its own pass, deliberately BEFORE the `mediaFields` early-return, writing `src` as well as `currentFile`); the earlier slots rendered as "no media" before because renderer consumers read only the inlined `currentFile.source`. (Infra view: `vivreal-media-cdn`.)

### The site read leaves unread fields in Atlas (v6, #121)

`getSiteDetails` is the hottest read in the fleet (one origin read per live site per CloudFront window), and on the shared Atlas tier every byte counts against the data-out quota. It is an `aggregate` with an EXCLUSION list, `SITE_READ_EXCLUDED_FIELDS` (the stale `siteDetails.values.favicon` mirror, `instantiation`, `deployment`, `campaignSender`), plus `pages[].collections` blanked to `[]` on every page that HAS blocks (the legacy binding mirror is read only for a block-less page). It shipped together with Vivreal_Templates #192, whose subscribe fallback became block-gated. An exclusion on purpose, so a field added later is served rather than dropped: before adding a key, prove no consumer of `GET /tenant/siteDetails` reads it.

- **This repo's `errorHandler` NEVER calls `next()`, unlike the other backends' (`src/scripts/errorHandler.js`, 2026-09-23).** It only serializes the error onto `req.resData` for `handleTenantRoutes` to write. Its old trailing `next()` raced Express's deferred 404 on every 4xx (the `trackApiUsage()` await yields the loop), so callers got `Cannot GET /tenant/...` or a 502 from a double-send. A middleware that must continue the chain calls `next()` itself (only `frozenCheck`'s malformed-context pass-through does). Before that, `frozenCheck` calling the old handler from router position served frozen accounts a 200 (#69). Do not port another backend's `errorHandler` here, and test any gate by the status on the wire.
- **A handled 4xx/5xx is a SUCCESSFUL Lambda invocation** under serverless-express, so `AWS/Lambda Errors` never moves. Alarm on a log literal the code emits on every failure exit, paired with an API Gateway 5xx alarm for throttled requests that never ran.

### frozenCheck

`frozenCheck` middleware reads `frozen` from authorizer context. **A paused group is READ ONLY, not dark (H127, 2026-09-23):** the allowlist in `src/scripts/frozenPolicy.js` keeps serving the three content GETs, `preview`, `mcp.json`, `llms.txt`, `schedule.ics`, `delivery-quote` and `POST /sites/:siteId/mcp` (write tools refused inside `mcpRpc.js`), and refuses only `createCheckoutSession`, `validateCoupon`, `definedCollectionObject`, `sendContactEmail` and `sendOrderPlacedEmail` with 400 `GroupFrozen`. It used to refuse every route, which made Vivreal_Templates replace every page with a 503 interstitial. Consumers gate on the envelope's `code: 'GroupFrozen'`, never on the sentence (Client CLAUDE.md:198-205). `test/frozenPolicy.routes.test.js` fails on an unclassified route. **P0 fix (2026-07):** API Gateway stringifies authorizer context, so `frozen: false` arrived as the truthy string `"false"` and threw GroupFrozen on 18 non-frozen groups fleet-wide (triggered by the schemas 1.15.1→1.22.0 redeploy). `frozenCheck.js` now compares `=== true || === 'true'`.

### Quota gates: BOTH neutralized (CDN W4: API W12): over-cap never 402s

`checkCdnUsageLimit` in `trackApiUsage.js` **no longer hard-402s** groups over their CDN cap, it falls through to `allowed: true`. Vivreal absorbs the overage and meters it via `cdnUsage.totalBytes`; customer sites never go down for CDN usage, and availability is bounded by the infra kill-switch, not this gate. **API-quota exhaustion no longer 402s either (W12 step-3, resolved 2026-07):** over-quota without overage enrollment falls through to `allowed: true` in `src/scripts/trackApiUsage.js`, still metered via `apiUsage.totalCalls`. Driver: the W6 package-authoritative flip dropped two free-tier groups' effective quota below accumulated usage and both customer sites served empty pages for days. **There are no 402s left at all as of 2026-09-20**: both `if (!usageCheck.allowed)` branches were deleted from `src/api/handlers.js`, and a tripped spending cap keeps serving and raises an alert instead. The only request block on the tenant path is `frozenCheck`, plus IP rate limiting (429) in `checkRateLimit.js` (Client CLAUDE.md, Usage Metering). Quota reads are package-authoritative (W6, tier-quotas (read the pin from package.json)): `getApiQuota`/`getCdnQuota`/agent spending-cap read `getTierQuotas(tier)`, the doc-first arms and six self-heal/mirror writes (with their redundant socket broadcasts) are gone.

### Adding a route: the per-route SAM-event rule

VR_Client_API is **SAM** (`sam-template.yaml`) with **one explicit API Gateway event per route**, there is **no catch-all `{proxy+}` integration** (the only greedy event is OPTIONS-only, for CORS preflight). Adding the Express route is not enough: if the gateway has no event for the path, the request never reaches Express and is rejected at the edge (it falls through to the default IAM-protected resource). **Always add the matching per-route event to the SAM template when you add a route.** `VR_Client_Auth` (the API-key authorizer) is **Serverless Framework** (`serverless.yml`) and only changes when the *authorizer* logic does, not for new content routes. (The same miss bites CMS as a 403, where the route belongs in `base.yaml`'s route list rather than an event, and Secure as a 502: `vivreal-lambda` deploy reference + `vivreal-auth-architecture`.)

### Gotchas

- **Array media-signing latent bug (fixed 2026-05-27, commit b3558ab):** the `targetField.name` pattern silently no-op'd on arrays; the bug lived in 5 duplicate copies (3 inline + 2 helpers). Galleries never signed despite appearing to work. Now one shared impl. Watch for regressions in media-signing helpers; `looksLikeMediaItem` requires `mimeType`. (Full bug class: `vivreal-media-cdn`.)
- Responses can be very large. CORS allows credentials for customer sites; the Amplify origin is anchored to our own app ids, not to AWS's whole `amplifyapp.com` domain (`c5dd6e0`, 2026-09-27). Over-cap NEVER 402s (see "Quota gates, BOTH neutralized").
- The old `basic/` + `ecommerce/` alternate-deploy dirs are DELETED, one deploy config now.
- arm64-only. Sentry traces sample at `SENTRY_TRACES_SAMPLE_RATE` (read `sam-template.yaml` at the deployed line: before release C a `SentryTracesSampleRate` parameter defaulting to `1.0`; since release C (live 2026-11-24) a literal `'0.2'` with a `tracesSampler`, see "Release C" below), and filter `GET /health`. (`aws-xray-sdk` in package.json is vestigial, zero code refs.)
- This is the **public unbounded service**, its connection-manager health is critical. Tenant databases are now `useDb` views of ONE shared client (`src/scripts/mongo.js`), 4 sockets typical and 6 at most per container whatever the tenant count (Client CLAUDE.md, Multi-Tenant Database). Saturating Atlas conns here can 500 the whole platform, it's the one capped via reserved concurrency. See `vivreal-atlas-topology` + `vivreal-lambda`.
- **Public content GET filter-drop fix (2026-08)**: `getCollectionObjects` was silently dropping requested filter keys when a collection had >50 items or a sparse field, sampling now falls back correctly. Filter fan-out is bounded server-side: validator caps `filters` at 12 keys, existence checks sliced to 5.
- **Media-signing completeness sweep (2026-08)**: sites with no `mediaFields` registry now get page/hero/cta/chrome media signed too, closed gaps in the cta subtree (band-variant `art[]`), the two wordmark seats (`hero.wordmark.image`, `footer.wordmark.imageKey`), `hero.collage[]`/`hero.overlays[]`, and per-binding `sectionConfig` media.
- **VR_Client_API now has ESLint + a 100%-branch-coverage gate + husky pre-push** (measures `src/**`, not a hand-enumerated allowlist).
- **VR_Client_Auth**: Mongo timeouts are now bounded throughout the authorizer, with a new test harness that closed 3 fail-closed defects; the deployed Lambda bundle now EXCLUDES non-runtime scripts/tests/docs (a seed script used to ship inside the authorizer zip).
- The consolidated prod-bug punch list (portal + all backends, fixed vs still-open) lives at `Vivreal_Portal_Mobile/docs/projects/portal-frontend-testing-strategy/prod-bugs-found.md`.
- **Storefront product filters match server-side** by a Mongo equality query in VR_Client_API: an array matches by containment, and the comparison is case-sensitive.

## Sign-ups, the site clock and the calendar feed (v7 to v7.2, live 2026-10-20/21)
- **A site sign-up is one step (v7.2, owner 2026-10-20): typing the address is the consent.** A NEW person on a subscribers list is saved `subscribed` with `consentSource: 'capture'` and gets no confirmation email (`src/services/tenant/createDefinedCollectionObject.js`, `createSubscriber` and `newSignUpStatus`). Only the two platform suppression reasons that are facts about the ADDRESS block: `hard_bounce` saves the row `bounced`, `complaint` saves it `complained`, each with `suppressedAt` (`BLOCKING_STATUS_BY_REASON`). `unsubscribe_link`, `list_unsubscribe_header` and `manual` are opt-outs from Vivreal's own mail and do not block a business's list. A suppression list that cannot be read fails closed to `pending`.
- **A repeat sign-up never writes a second row.** A `pending` person who signs up again moves to `subscribed`, `consentSource: 'capture'`, in one conditional write that skips a suppressed row (`subscribePendingSignUp`; `confirmedAt` is not written, nobody clicked a link). An `unsubscribed` person is never resubscribed here: they are sent a rejoin email (`askUnsubscribedToRejoin`, claim first then send, at most one per `REJOIN_COOLDOWN_MS` of 7 days, never to a row with `suppressedAt`), and only their click on VR_Main_API's confirm link puts them back. `REJOIN_COOLDOWN_MS` (`src/shared/subscribeConfirmToken.js`) must equal Main's `OWNER_RESEND_COOLDOWN_MS`.
- **Every sign-up answers the same:** `201 { _id: null, accepted: true }` (`SIGNUP_ACCEPTED`) held to a 1,000 ms floor on every arm (`SIGNUP_RESPONSE_FLOOR_MS`), so the answer never tells a stranger whether an address was on the list. A refused payload is a silent accept that writes nothing.
- **Visitor email addresses are redacted by VALUE in logs and Sentry (v7.2).** `src/scripts/redactSensitive.js` replaces any address inside any string with `[REDACTED_EMAIL]`, because a sign-up stores the address under whatever key the owner's list uses, so no key list can find it (the error handler once logged it in full). `src/scripts/sentry.js` applies it in `beforeSend` and in `beforeSendLog`, the one hook every Sentry log line passes. Never log a request body around it.
- **The business time zone is the site's zone (v7.1, owner 2026-10-20).** `getSiteDetails` serves `siteDetails.values.timezone` as the business zone (`groups.timezone`), falling back to the site's own stored value (`src/shared/siteTimeZone.js`). Both go through `canonicalTimeZone`, the rule VR_Secure_API stores a zone with: a link or another case becomes the canonical IANA name, `UTC` is accepted, a fixed offset is refused. Templates spreads the value into `siteData.timezone`, the zone every renderer date falls back to; a zone a page or section sets still wins on that page.
- **The calendar feed lists occurrences (v7.1).** `/sites/:siteId/feeds/schedule.ics` emits one event per occurrence of a repeating stop, decided by the renderer's own `readStopTiming`, `stopOccurrences` and `scheduleTimezone` from `@hillbombcreations/site-renderer/bindings` (`src/api/site/feeds/_helpers/feedOccurrences.js`), so the feed and the Schedule page agree by construction. Zone chain (`generateScheduleIcs.js`, `resolveTimezone`): the schedule toolbar's zone, the page labels' zone, the business zone, then UTC. Window: 90 days back, 26 weeks ahead, capped at `MAX_STOP_OCCURRENCES` with upcoming occurrences kept first. A repeating stop's end date means "repeat until that date". One-off stops keep the UID they always had. The feed therefore moves with THIS repo's renderer pin, which need not equal Templates': read both lockfiles before comparing page and feed.

## Release D (VR_Client_API read at the approved head `fbc86e24`; pending: ships in release D with step D3; live once that step's deploy is proven)

Written as the state after D3 (pending: live once that step's deploy is proven); re-read at `origin/stable` before you act on a row.
- **Purchase by option** (F660, F709, F782): one function, `purchaseOptions(provider, item)`
  (`src/api/site/_helpers/purchaseOptions.js`), names the options a product is bought by for both read tools and the
  purchase, so an agent can name only what it was shown (`names` never comes from `usingVariant.values`). The Site MCP's
  `initiate_purchase` (`src/api/site/tools/initiatePurchase.js`) resolves the provider with the mutex reader (none is
  `NOT_AVAILABLE` on a paused list, else `NO_PAYMENTS`), checks the product is on this shop's list and `purchasable`,
  then the option and the quantity (above 3 is `QUANTITY_NEEDS_SITE`), for Stripe and Square alike.
- **Seasons** (F749): a list read computes `seasonOut` for a product shown as coming back (when, never why) and adds it
  to the public integration fields; `purchasability.js` reads a product out of season, or one judged with no day, as
  `out_of_season`, so checkout and the Site MCP refuse it and the refusal names the lines.
- **Coupon refusals are expected** (F761): the 409 for a code that no longer passes, or whose cap filled before its
  hold, is an `expectedDenial` (`src/api/tenant/_helpers/coupon.js`): logged at warn, counted by the
  `UncapturedRefusals` filter, no Sentry event; the status, sentence and body are unchanged.
- **Square links close on time** (F781): a cart's Square payment link stores `linkClose` (`{ at, kind: 'cart' }`), the
  close time VR_CMS_API's sweep reads (`squarePaymentLinks.js`).
- **The site read's fields** (F667): `getSiteDetails` leaves out the portal's save stamps (`lastSave`,
  `recentSaves`), which nothing under `src/` or in the renderer's agent module reads.

## Release C (live 2026-11-24; read at the deployed lines: VR_Client_API `origin/stable` `8249a02f` v2.25.0, VR_Client_Auth `origin/main` `8a182057`)

Each deployed tree equals its approved head first read here (Client `3555c68` #145, Client Auth `65f70e3` #34) except
for the version stamps, compared file by file with the GitHub compare API on 2026-11-24.

- **Client Auth: a database error is thrown, never a Deny** (CA-1 to CA-4). A transient error (tenant-db's
  `isDbUnavailable` names, such as `MongoNetworkError` and `MongoServerSelectionError`, plus the driver's retryable read
  codes) gets ONE retry of the connect and lookup (`auth_db_retry`); after that, and for any other lookup error, the
  handler throws, so API Gateway answers 500 and caches nothing. A cached Deny for a lost socket during Atlas maintenance
  (2026-11-21) made live pages answer 403 for a valid key for the 60 s result TTL. Fail closed still holds: no error
  returns an Allow, and a missing token, an unknown key and an unroutable placement still Deny. Both `ConnectFailures`
  filters now match `MongoNetworkError` (held equal by a test), and `VR-Client-Auth-lambda-errors` pages only across
  two consecutive minutes.
- **The cart's list tick** (F557): the cart's own "Email me news and offers" box sets `vr_list` only when it was
  ticked, the site's cart setting `askToJoinList` is on and a list resolved. On Stripe the Client also writes a
  `checkout_list_ticks` row in the TENANT database (native, `{ _id: <session id>, groupID, listId, createdAt }`, no
  personal data) right after Stripe made the session, so VR_CMS_API's paid webhook can tell Vivreal's cart from a
  session a shop made itself. The write fails closed and never fails the sale (2 s bound, ids only in the log); its
  TTL index (`createdAt_ttl_30d`) is a release data step on every tenant database, never created by a request.
- **The checkout question and its answers** (F381, F642): a product's `objectValue.checkoutQuestion` becomes one of
  Stripe's own `custom_fields` (at most three, key `vrq<product id>`; a Stripe refusal naming `custom_fields` drops
  them once rather than lose the sale). On Square the cart asks it, and the answers ride the first Square line of each
  asked product as `uid: 'vrq-<k>'` with a `note`; a required one unanswered is 409 `QUESTION_REQUIRED`. The answers
  reach the owner's "New order" email only, never the customer's receipt or a log; both shapes are pinned by shared
  case files with VR_CMS_API.
- **One price, stock counted per size** (D-P9-5): a product with one price and a per-size `stock` object is sold by
  the size: the cart line names it (`products[].option`), both checkouts hold each size against `stock[size]`, a
  short size is named in the 409 `INSUFFICIENT_STOCK` items as `{ priceId, option, available }`, a line with no counted
  size is 409 `ITEM_NO_LONGER_AVAILABLE`, and the split rides Stripe metadata `vr_option_qty_<n>` or one Square line per
  size (`metadata.vr_option`). The rule is `test/fixtures/tracked-stock-cases.json`, which VR_CMS_API byte copies.
- **Square checkout at parity** (F644, SQP): codes work on Square shops by the same rulebook, one pure `priceLines`
  shared by both providers (the larger of the sale and the code per line, never both); a code's line carries a
  `code-<n>` discount and the order `vr_coupon`; a capped code's hold lasts 75 minutes, its `square_payment_links` row is
  written before the link, and VR_CMS_API's sweep closes an unpaid link. "Paid" on Square is the shared
  `square-paid-cases.json` rule (K-A).
- **Seasonal products** (F526): `objectValue._sellWindow` judged by one `windowState` on the BUSINESS's day
  (`groups.timezone` only; no readable zone means a windowed product does not sell); the list leaves an out-of-season
  product out in the query, both checkouts refuse it (409 `ITEM_NO_LONGER_AVAILABLE`, reason `out_of_season`), and the
  Site MCP purchase answers "Product not available.".
- **The pickup place** (F592): checkout writes `vr_pickup_place` from the site's own address onto the order.
- **Tracing** (F568): one span per request from `src/lambda.js`, sampled at 20% by a `tracesSampler`
  (`SENTRY_TRACES_SAMPLE_RATE` is a literal `'0.2'` in Globals). The older line "100% in prod" is retired.

## Release B checkout, v2.23.0 (live 2026-11-17, read at `origin/stable` `7c76374`)

- **Sales tax at checkout only when the shop's switch is on.** Stripe: `src/api/site/_helpers/stripeSalesTax.js` `salesTaxOnFor(element)` reads the ACTIVE Stripe element's `salesTax.on === true`, saved against the account and mode the element holds now; anything else, absent or unreadable included, is OFF (a failed read logs `content.checkout.tax.flag_unread`). ON adds exactly `automatic_tax: { enabled: true }` to the store session (the storefront and the Site MCP purchase both); OFF sends the old body byte for byte. Square: `resolveSquareKey` answers `salesTaxOn` from the element it already holds, true only when `salesTax.on === true` and `salesTax.merchantId` equals the merchant of the account it charges through (non-empty on both sides); ON adds exactly `order.pricing_options: { auto_apply_taxes: true }` to CreatePaymentLink. The switch is written only by VR_Secure_API's tax routes (`vivreal-knowledge:vivreal-secure-api-knowledge`).
- **The retry order on a refused Stripe session** (`createStoreSession` in `src/services/tenant/createCheckoutSession.js`, at most three calls, each dropping a key that was present): (1) a CODED tax refusal (`stripe_tax_inactive`, `taxes_calculation_failed`, or a `param` naming `automatic_tax`) drops the tax; otherwise (2) a refusal of the branding (`isBrandingRejection`, the look) drops the branding; otherwise (3) an UNCODED 400 (no code, no param) on a session that sent tax drops the tax; otherwise (4) it fails. Never on a 403, 429 or 5xx. The order matters because Stripe's logo refusal is uncoded too: tested the other way round, a logo fault on a taxed shop sold untaxed and blamed her tax setup (review #142 B1). Square retries once without `pricing_options` on a 400 naming that field, under a fresh idempotency key and the same hold. Events: `content.checkout.tax.refused`, `.retry_succeeded`, `.retry_failed` (warn). The alarm `VR-Client-API-checkout-tax-dropped` counts `tax.refused` (an order sold untaxed after a refusal) and `tax.flag_unread` (the switch could not be read); it was created with its actions off, and they are on since v2.24.0.
- **One shared stock count.** A product priced per option (Stripe `default_price` a map; Square `price` a map, CL-STK4) whose `objectValue.stock` is ONE number holds one count for every option: the resolver answers it with `sharedStock: true`, the precheck sums every line of that product against it and a short product names every line in cart order, and the hold is taken under `variantKey` null so `stockHold.js` sums the lines. Per-option maps and a missing or non-numeric stock keep the old rule. `test/fixtures/tracked-stock-cases.json` is byte-identical to Vivreal_Templates' copy under a parity test; VR_CMS_API's paid webhooks take the units off the same number.
- **v2.24.0, the rest of release B (live 2026-11-19, read at `origin/stable` `055533c3`, merge `8c0dd753`).** Node 24 and the workload permissions boundary on the function's role (#141). #143 (F400): the tax alarm's words name Square beside Stripe and match what it counts, `flag_unread` counts for any shop, and an uncoded Stripe refusal counts as a tax drop only when the untaxed attempt is accepted. A shared count's hold refusal logs every line (F390 N3).

## v2.17.4 to v2.17.6 (read at `origin/stable` `221675b`)

- **Stale-if-error serving** (#129, v2.17.5): the three CloudFront-cached content GETs (`/tenant/siteDetails`, `/tenant/collectionObjects`, `/tenant/integrationObjects`) send `public, s-maxage=60, max-age=0, stale-if-error=86400`, so `client.vivreal.io` answers the last good response through a real Client API outage (origin 5xx or timeout).
- **Cold-connect storm fix** (#130, v2.17.6, VR-CLIENT-API-18): the usage meter fails OPEN on `isDbUnavailable` only (`usage.meter_skipped`, and the CDN meter and usage track are skipped for that request), any other error still throws; `connectTenantDb` retries once after up to 1 s of jitter, only on `isDbUnavailable` and only with at least 16000 ms of Lambda time left, so a request makes at most two connect attempts; Sentry fingerprints `DbUnavailableError` as one issue.
- **Sellability fields** (#128, v2.17.4): both product list paths give every item `purchasable`; `notForSaleVariants` appears only when a size is archived; `saleState` is stripped. One rule, `assessSellability` in `purchasability.js`, whose truth table is a byte copy of VR_CMS_API's `test/fixtures/sellability-truth-table.json` under a parity test. The Site MCP `initiatePurchase` reads `purchasable`. Same PR: `siteDetails.indexNowKey` (an HMAC of the site id under `INDEXNOW_KEY_SECRET`), real page dates and the business block for `llms.txt`.

## Deploy model: release train, VR_Client_API only

Prod serves `stable`, never `main`. The shared model (dispatched cut and promote, the weekly crons retired 2026-11-04, backport as a patch, rollback needing a manual `lambda_api.yml` run) is in `vivreal-infra:vivreal-lambda` `references/deploy.md`; this repo's runbook is `docs/RELEASE.md`. **VR_Client_Auth is not on the train**: it deploys straight off a push to `main`.

## Before you report an absence

Load `vivreal-workflow:verification-discipline`: a zero is only evidence once the same query returns a known hit. Two of its worked examples are this stack's own surfaces: an `aws s3api head-object` against a bucket that does not exist in the account (a 404 that meant "no such bucket"), and a 403 from `media.vivreal.io`, which enforces `TrustedKeyGroups`, so EVERY unsigned request is 403 whether or not the object exists. Name the bucket, ref or collection you queried and prove it can return a known hit.

## Lambda and MongoDB checklist (ported from the `client-stack` expert agent, 2026-10-20)

The expert agents are retired (2026-10-28), so the review checklist they used to carry lives
here. Query rules (tenant scoping, the mainDb `_id`
lookup, the `publishDate` and `archived` filters) live in `vivreal-knowledge:vivreal-db`, and
packaging and limits in `vivreal-infra:vivreal-lambda`; they are not repeated here.

### AWS Lambda best-practice alignment

- Two Lambdas, two different deploy frameworks (SAM + Serverless). Verify each is deployed via its own pipeline.
- Authorizer cache: API Gateway authorizer-level TTL. Changes to API key revocation only take effect after TTL expiry.
- Connection reuse: Mongo client must be top-level. Cold-start without connection reuse triples latency.
- IAM: authorizer needs only Mongo read + decryption; client API needs Mongo read + S3 read + Stripe read.
- Timeout budget: authorizer 290s but should respond in <500ms p99; client API 30s but should respond in <2s p99.
- Cold start: this is the highest-traffic backend, provisioned concurrency may be justified at scale.
- Reserved concurrency was raised once for crawler bursts and then LOWERED on 2026-09-21 because each container holds Mongo pools against a shared Atlas connection cap (`vivreal-hq/docs/projects/atlas-connection-fixes-2026-09-15/spec.md`); the ConcurrentExecutions alarm was recalibrated to the new ceiling in the same change, so read both from `sam-template.yaml`. Alarms on Throttles, ConcurrentExecutions and Duration p95 exist behind the optional `AlarmNotificationArn` param, plus a `MonitoringSubscription` (CacheHitRate) + CloudWatch dashboard for the edge cache and a locked-down `ClientApiCloudFrontLogsBucket` (SSE, 90d expiry).

### MongoDB consistency & performance

- Multi-tenant via authorizer-injected `database` context. Same dbKey routing as CMS API.
- Mostly read-only. The writes are the public form arms (`POST /tenant/definedCollectionObject`: sign-ups, reviews and the other site forms; the contact store) and the sign-up bookkeeping above (the pending flip, the rejoin claim). Each is a conditional write scoped by `groupID` and the list's `collectionObj.refID`.
- Index audit: every customer-facing query must hit an index. `groupID + publishDate + archived` compound index for collection objects.
- Read concern: `local` is fine for content; consider `majority` if there's read-after-write coupling with CMS API writes.

## Facts moved from the retired expert agent (2026-10-28)

- **Media URLs are signed at REQUEST time, not render time (2026-09-28, P0C).** `buildMediaUrl.js` now returns a stable link to this API's own `GET /media` route (`MEDIA_REDIRECT_BASE_URL`, on `client.vivreal.io`), which signs fresh on every request and 302-redirects to the signed `media.vivreal.io` object, so an ISR page cached longer than a signature's TTL no longer serves dead images. Exception, on purpose: `richTextImageUrls.js` still signs inline rich-text images immediately, because the renderer's sanitiser drops any inline `<img>` whose src does not start with the media host, and those signed links DO expire inside cached HTML. So "a picture went blank on a cached page" is a rich-text inline image until proven otherwise. A media key with an unpaired surrogate or a parenthesis used to 500 or blank; both fixed 2026-09-30.
- **The public read sorts by `{ 'objectValue.order': 1, _id: 1 }`** (`DEFAULT_COLLECTION_OBJECT_SORT`, `src/services/tenant/HelpFunctions/collectionObjectOrder.js`, shared by the composed read and the SSR door so they cannot drift; fixed v2.8.1, #79, after eleven months of index-scan order). The second key makes it a total order: without it a plan-cache eviction could reorder every list on every site with no content edit. Where no item carries an `order`, the result is insertion order, which is what Studio's "Original order" promises. A requested `sort=order:asc` is prefixed to `objectValue.order` and carries an `_id` tiebreak.
- **Known residual, not a defect: MongoDB sorts a missing field BEFORE any number**, so on a partly-numbered list the un-numbered items go first. "Missing last" is not expressible in a `find` sort and the aggregation rewrite was judged not worth it.
- **Still sorted by `createdAt`, deliberately:** `getIntegrationObjects.js` here, and `getCollectionGroups.js` + `getIntegrationObjects.js` in VR_CMS_API.
- **Two cache layers sit between a promote and a visitor, and the second one is the one people forget.** Site DATA is served through the client API distribution (the one aliased `client.vivreal.io`; read its id with `aws cloudfront list-distributions --query "DistributionList.Items[?Aliases.Items[?@=='client.vivreal.io']].Id" --output text`), which holds each content read for its `s-maxage` window (read it off the controller); invalidating only the site distribution leaves this API serving the old body. For a SITE-RECORD change: write the record, invalidate that distribution, wait past that window, then let the site regenerate (or redeploy its Amplify branch).
- **A collection-object save reaches a live site in seconds** (measured 12 and 26 s to vivreal.io home with no invalidation and no redeploy, once its stored Amplify buildSpec was fixed; see `vivreal-templates-knowledge`). vivreal.io also has a THIRD layer: CloudFront `<vivreal-io-distribution-id>` (real id in vivreal-hq `docs/dev-docs/05-reference/aws-estate.md`) in front of Amplify's own, honouring `stale-while-revalidate`, so the first visitor after an origin refresh can still get the old copy once.
- **A `fetch failed` from a Templates site is not necessarily this API failing.** Amplify compute freezes each site's process between requests, so the first request after an idle gap could reuse a dead keep-alive socket and fail before TLS without ever reaching VR_Client_API (Templates #158 retries such reads on a fresh connection; look for `[clientFetch] connection failed ... retry n` in the site's compute log). Check that log before blaming this stack; this API's own logs show nothing for those requests.
- **A cold apex under a rapid sweep answers 504, and it is not an outage.** A CloudFront cache miss on the apex can take seconds while `www` is a hit. Re-request one at a time before filing.
- **Deployed versions belong to the deployed line, not to this file.** Read them: `git show <line>:package.json` for a service version, the consumer lockfile for a package pin, the release JSON endpoint (more than once) for the portal, and the registry for a published package. Every version this file used to name went stale inside two weeks, and a stale version reads exactly like a current one.
