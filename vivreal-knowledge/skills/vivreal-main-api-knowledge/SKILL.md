---
name: vivreal-main-api-knowledge
description: 'Use when working in VR_Main_API, Vivreal''s public/unauthenticated backend (NEXT_PUBLIC_MAIN_API) for auth/signup, SSO, password reset, the demo-account claim flow, transactional and lifecycle email, Meta deauthorize/data-deletion callbacks, owner email campaigns, and unsubscribe. Covers its seven Lambdas, the sendTemplatedEmail→SQS→SES spine, the suppressions/emailEvents idempotency model, tenant placement and tier-quota gates at login, and the `leads` collection. Triggers on: VR_Main_API, Main API, login, signup, register, password reset, SSO, claim account, claim token, welcome email, activation nudge, lifecycle email, usage nag, sendTemplatedEmail, unsubscribe, suppressions, emailEvents, leads collection, tenant placement, tier quotas, Meta deauthorize, data deletion, email campaigns, EmailEvents, social staleness digest, subscriber confirm, rejoin, unsubscribe every row, notification surface. Source of truth: `VR_Main_API` `CLAUDE.md` (and the docs it links) at `origin/stable`.'
---

# VR_Main_API: knowledge digest

**Cross-repo flows, decisions and maps:** the vivreal-hq dev docs under `${VIVREAL_REPOS}/_wt/hq-main/docs/dev-docs/`, starting at `03-use-cases/U17-login-and-signup.md`, `05-reference/email.md`; `npm run docs:route -- "sign-in and email"` from vivreal-hq names the rest. This skill and the repo's `CLAUDE.md` own the repo's internals.

**Using this skill.** It is loaded into the caller's own context; there is no expert agent to dispatch. Cite file:line at the deploy line's SHA for anything you act on, and re-derive any count or roster from source before you rely on it.

Source of truth: `VR_Main_API` `CLAUDE.md` (and the docs it links) at `origin/stable`.

Last synced: 2026-10-21 against `origin/stable` (tag v2.15.2, the v7.2 hotfix line; read the tag)

The public-facing API: the **only unauthenticated-flow backend** (login, register, password reset, claim, email). Maps to `NEXT_PUBLIC_MAIN_API`. Express + serverless-express on Lambda (Node 24 on every function since v2.21.0, 2026-11-19, arm64; `sam-template.yaml` `Runtime: nodejs24.x`), JavaScript, MongoDB + DynamoDB (WebSockets), Cognito, SAM. Read `${VIVREAL_REPOS}/VR_Main_API/CLAUDE.md` for the full route list (refreshed 2026-10-02).

## Architecture: the functions (re-derive the roster from `sam-template.yaml` on `origin/stable`)

Since v7 the roster also carries `SubscriberConfirmFunction` and `SubscriberConfirmResumeFunction` (V7.221, below). `ExpressLambdaFunction` (the monolith app, one greedy `/{proxy+}` route, no authorizer), `EmailConsumerFunction` (SQS consumer that does the actual SES sends), `EmailEventsFunction` (consumes SES events for transactional and lifecycle mail and writes the global `suppressions` list), `CampaignSendFunction` and `CampaignEventsFunction` (owner-authored email campaigns, sent through the separate campaigns AWS account, with their own queues, DLQs and alarms), `LifecycleScanFunction` (hourly EventBridge cron, FOUR independent guarded passes: the lead-age RULES drips, `runUsageNagScan`, the billing-rules scanner, and the opt-in weekly social-staleness digest), and `NotificationConsumerFunction` (`notificationConsumer.handler`, 256MB/30s, reserved concurrency 2; consumes `vivreal-notification-queue`, SQS batch-size-1, CFN-owned in THIS repo with its DLQ, queue URL exported for the cross-repo SSM handoff; resolves `pushsubscriptions`/`pushpreferences` against the main Vivreal DB via its own connection `src/notificationConsumer/db.js`, deliberately not `hbcreations/scripts/db.js`; sends web-push via VAPID. Ported from VR_Secure_API's `sendPushToGroup` with a fix: the original's inline `.catch()` made every send report fulfilled regardless of outcome. First producer: EventHandler's `markSiteLive`). Layout: `app.js` / `lambda.js` / `socket.js`, then `hbcreations/{api,services,models,scripts,config}` + `services/email/`, `emailConsumer/`, `lifecycleScan/`. (`src/stripe/` is long gone, no Stripe product routes here anymore.)

## Routes (highlights)

- Health: `GET /health`, liveness only, no I/O, and it reports the deployed commit as `release`. The old `src/helathCheckFns.js` (an unauthenticated endpoint that created and deleted production Cognito users, with three committed password literals) is DELETED; the literals remain in history and still need rotating (vivreal-hq `docs/projects/shipped-ledger.md`, 2026-09-22 evening).
- Auth: `POST /api/user` (signup), `/api/user/login`, `/api/user/loginSSO`, `/api/user/verifyEmail`, `/api/user/forgotUsername`, `/api/user/resendVerification`, `/api/user/requestPasswordReset`, `/api/user/resetPassword`, `GET /api/user/checkRegisterValue`. `/api/user/signUserOut` was removed in PR #34 (Main CLAUDE.md:164-168).
- Campaigns (public, token-gated): `GET/POST /api/campaigns/confirm` (confirms a person the owner added or imported, or a rejoin; site sign-ups are one step since v7.2 and never see it) and `GET/POST /api/campaigns/unsubscribe` (every matching row on the list, see v7 below).
- Demo-account claim (public, the token IS the auth): `POST /api/claim/verify` + `POST /api/claim/complete` (`services/claim/`, `verifyClaim`, `completeClaim`, `hashToken`, `changeClaimEmail`). Verify is **POST-only, reading `req.body.token`**, the 7-day claim token is an account-takeover credential that leaked into Sentry `request.url`/query_string/fetch-span `http.query` via the old GET `?token=`; GET was removed with NO alias. Claim email-change is rejected when another Cognito user holds that email, and **fails closed** when ListUsers truncates.
- Meta compliance: `POST /api/user/deauthorize/:provider`, `POST /api/user/data-deletion/:provider`, `GET /api/user/data-deletion/status` (bypass `handleHBRoutes`, scoped urlencoded parsers). Deauthorize/data-deletion now purge the tenant's Platform Data, match users by app-scoped user id, and replay requests that previously answered `no_data`. **The deauthorize path is destructive across tenants:** `removeMetaAccounts` pulls every account matching the Meta identity from up to `MAX_GROUPS_PER_CALLBACK` (10) groups, then has VR_CMS_API purge the synced posts and their re-hosted pictures (`src/hbcreations/api/users/metaCallbacks.js:137-242`). It fires when a Facebook user removes the Vivreal app with Meta's notify option on, so read `vivreal-social-sync` before anyone removes the app from a Facebook account that is connected to more than one Vivreal group.
- Email: `/api/sendSupportEmail` (the portal's Help form); `GET/POST /api/unsubscribe` (RFC 8058 one-click, HMAC token via `UNSUBSCRIBE_SECRET`).
- **`POST /api/sendContactUsEmail` DOES NOT EXIST. Deleted 2026-09-23, do not re-add it.** Its route, its mailer and its validator are all gone from `src/hbcreations/`, each replaced by a comment saying so. A site's contact form posts to VR_Client_API, not here. `sendSupportEmail` survives deliberately and is a different thing.
- The portal proxies only `user/login` + `user/ssoLogin` here (both manual cookie-setting routes).

## The templated-email spine

- ONE send entry point: `sendTemplatedEmail()` → template registry + shared layout → `queueEmail()` (SQS `vivreal-email-queue`) → EmailConsumerFunction sends via SES. LifecycleScan never sends directly, enqueue only. (Bypasses the legacy `sendEmailService.js`, which hardcodes `from` and drops `replyTo`.)
- Two categories: **transactional** (`Vivreal <hello@vivreal.io>`, config set `vivreal-transactional`, always sends, includes the `welcome` email fired on first verify/SSO login) vs **lifecycle** (`"Sam from Vivreal" <the lifecycle sender address>`, replyTo hello@, config set `vivreal-lifecycle`, gated ONLY on the `suppressions` collection, NOT on the dormant `sendUpdates` flag).
- Lifecycle rules: every registered template declares a `status` (`cron`, `direct` or `parked` with a `parkedReason`), enforced at load by `templates/assertTemplateShape.js`; the default `LIFECYCLE_ACTIVE_RULES` is DERIVED from the `cron` set and a test fails if `sam-template.yaml` disagrees. **All twelve lifecycle templates are `cron` as of 2026-10-01**, nothing is parked (Main CLAUDE.md, Email Spine). An EMPTY `LIFECYCLE_ACTIVE_RULES` now means send nothing, and an unknown rule name is reported as `unknownRules` rather than silently disabling. Five billing rules are enabled and evaluate hourly against the groups that hold subscription state (how many do is a private figure, kept in the vivreal-hq figures file, never here); the run reports `billingCohort` so "an empty cohort" and "the webhook writer broke" stop looking identical. Hourly scan, 2h-wide rule windows, dedupe makes overlapping passes no-ops. Deterministic holdout via sha256(email) mod 100 < `LIFECYCLE_HOLDOUT_PERCENT` (default 10).
- **Group-scoped quota-nag templates** `usage-near-quota` + `usage-over-quota` (registered in `templates/index.js`), fired by lifecycleScan's `runUsageNagScan`, free-tier only, dedupe on (groupID, level, month), `cron` like every other lifecycle template.
- **Social staleness digest** (fourth lifecycle pass, opt-in weekly): reads its cohort from `emaildigestpreferences` FIRST, mails only a channel this repo's copy of the fetch-health resolver (`services/social/fetchHealth.js`) calls `frozen`, reads `integrations[].accounts[]` only, deduped on (groupID, recipient, ISO week). See `vivreal-social-sync`. They greet by **groupName, not firstName**. The existing nudges above are untouched.
- **Billing-rules scanner (Phase 1)**, a THIRD engine in `LifecycleScanFunction`, because the leads RULES loop selects by `createdAt` age and dedupes on `templateId:email` permanently while billing events recur. Each billing rule supplies `episodeKey(group)`; dedupe key = `templateId:groupID:episodeKey`, so a new episode re-arms with no cron-side reset. **NO Stripe SDK in this Lambda by design**, every field read (`subscriptionStatus`, `subscriptionCadence`, `currentPeriodEnd`, `cancellation.*`) is written onto the group doc by VR_Secure_API's webhook handlers; if those stop firing, the rules go quiet rather than sending something wrong.
- **Phase 3 billing rules**: `cancel-confirmed` (in-app cancellations, sent BEFORE access lapses, carries the access-until date + undo; mutually exclusive with `subscription-cancelled-confirm` by construction; episode = `cancellation.requestedAt`, which `reactivateSubscription` nulls, so cancel→reactivate→cancel re-arms); `win-back-30d` (ONE email 30 to 60 days after access ended, free tier only, body matched to the exit-survey reason, the 60-day upper bound doubles as a first-run blast guard; `cancellation.feedback` is deliberately never merged into an email, only the survey KEY reaches the template); `annual-renewal-reminder` (CA ARL advance notice, 30-day lead, excludes already-cancelled plans, never held out, legal obligation; the renewal amount is wired into the notice). **Holdout policy:** account-state + legally-required emails opt out of holdout; only win-back permits a holdout arm.
- Idempotency is claim-first: `emailEvents` row (unique partial index on `dedupeKey` = `templateId:email`) inserted BEFORE enqueue; enqueue failure rolls back the claim.
- **Bounce and complaint events ARE wired (H105, closed 2026-09-21)**: SES to SNS `vivreal-email-events` to SQS `vivreal-email-events-queue` to `EmailEventsFunction`, which writes `hard_bounce`/`complaint` suppressions; soft bounces are counted, never suppressed. The configuration set is attached by the CONSUMER (`emailConsumer/lambda.js`), so no producer can send unattributed mail, and since 2026-09-22 no production path sends outside the queue. `vivreal-outreach` is deliberately NOT given a destination here (it is VR_Outreach_API's set). `MatchingEventTypes` is camelCase (`renderingFailure`) and CloudFormation does not validate it (Main CLAUDE.md, Email Spine).
- **Mail chrome comes from `@hillbombcreations/email-brand`, pinned EXACT** (`package.json:62`, 1.1.0 on 2026-10-04); this repo keeps no copy of its own.

## v7 to v7.2 (live 2026-10-20/21, tags v2.15.1 and v2.15.2)
- **Who still gets a confirmation email.** Site sign-ups are one step since v7.2 (VR_Client_API saves them `subscribed`), so the confirm link now serves two cases: people an OWNER added or imported (VR_CMS_API `importSubscribers` sends an intent) and an unsubscribed person who signed up again and was sent a rejoin email (VR_Client_API).
- **V7.221 subscriber confirmation, two functions.** `SubscriberConfirmFunction` (`src/subscriberConfirm/lambda.js`) consumes `vivreal-subscriber-confirm-queue` one message at a time and works one slice of a run; it is a plain handler that THROWS, so a bad message or a database fault goes back to the queue, `maxReceiveCount` and the DLQ alarm see it, and only settled outcomes return. `SubscriberConfirmResumeFunction` (`src/subscriberConfirmResume/lambda.js`, `cron(25 * * * ? *)`) re-enqueues due and silent runs and expires stale ones; it cannot send mail itself. Every decision is in `services/email/subscriberConfirm/{breaker,claim,intent,limits,processSlice,render,resume,runs}.js`. The intent shape (`intent.js`) is a hand copy of CMS's `SUBSCRIBER_CONFIRM_INTENT`, compared by vivreal-hq contract-drift.
- **Its ceilings and stops.** Daily ceilings per business and overall (`limits.js`, `DEFAULT_GROUP_DAILY`, `DEFAULT_GLOBAL_DAILY`, overridable by `SUBSCRIBER_CONFIRM_GROUP_DAILY` / `SUBSCRIBER_CONFIRM_GLOBAL_DAILY`); one re-ask per `OWNER_RESEND_COOLDOWN_MS` (`claim.js`, 7 days, which VR_Client_API's `REJOIN_COOLDOWN_MS` must equal); a GROUP breaker over this path's own sends for that business in the trailing 7 days and an ACCOUNT breaker at half of SES's review lines (`breaker.js`; a read failure pauses rather than proceeds). Read the thresholds there.
- **The confirm route** (`services/email/subscribeConfirm.js`) moves `pending` to `subscribed` only on a row with no `suppressedAt` whose address is not on the platform suppression list, and `unsubscribed` to `subscribed` only for a link issued after `unsubscribedAt`. A `bounced` or `complained` row is never moved. Its row filter is the address AND the list AND the business (`groupID` from the group document, never the token's spelling).
- **Unsubscribe and bounces move EVERY matching row (v7.2).** `campaignUnsubscribe.js` is an `updateMany` over `{ groupID, 'collectionObj.refID', subscriberEmail }` that skips rows already `unsubscribed` (so a second click keeps the original `unsubscribedAt` the rejoin cooldown reads); it answers `already` when every row was unsubscribed and `not-found` only when there is no row at all. `src/campaignEvents/lambda.js` suppresses bounced and complaining addresses with `updateMany` scoped to the campaign's list and its `groupID`; a campaign whose `groupID` differs from the event's group suppresses nobody and is reported (`campaignEvents.group_mismatch`, plus a Sentry message carrying ids only). The reason: `collection_objects` is shared by every group on a pod, and one list can hold the same address twice, which `sendBatches` mails twice.
- **Pushes are split by surface (v7).** `notificationConsumer` sends staff (pinned-recipient) types only to subscriptions with `surface: 'admin'` (the admin app's devices) and customer types only to the rest, and logs `no-subscriptions` when a staff push has no admin device (`src/notificationConsumer/lambda.js`; `surface` is declared in `db.js` so `strictQuery` keeps the filter). See `vivreal-infra:vivreal-notifications`.

## Release D (read at the approved head `053d0aba`; pending: ships in release D with step D4; live once that step's deploy is proven)

Written as the state after D4 (pending: live once that step's deploy is proven); re-read at `origin/stable` before you act on a row.
- **Upgrade emails** (UPG-E0 to UPG-E5, read with Secure's control plane): the lifecycle scan sends the day 2 site
  live email (`templates/day2-site-live.js`, E-1, reading the lead's `lastSeenAt`), the held sign-up email
  (`held-signup.js`, E-4) and the plan email after a limit (`plan-after-limit.js`, E-5); the usage nag is parked (E-0,
  `usage-near-quota.js`). The plan email is never sent without Vivreal's postal address: one copy
  (`services/email/postalAddress.js`), checked before a send is claimed, else the scan records `skipped`
  `no_postal_address` (`emailEventsSchema.js`). A test send from the admin app arrives as `upgTestSend` and goes only to
  an address on the allow list (`ADMIN_EMAILS` in production).
- **A one-name account** (COG-5, `services/users/ownerNames.js`): Cognito requires `family_name`, so VR_OnCall_Webhook's
  `InboundFederation` trigger (stack `vivreal-cognito-names`) stores `-` for a Google or LinkedIn account with none, and a person may type `-` at Register;
  `ownerNames` gives `''` for it wherever the identity is built (the member row, the Stripe customer, the staff push,
  the login answer). The raw directory readers keep the raw value, so the password sign-in's guard still reads it.

## Release C (live 2026-11-24 as v2.22.0; read at the deployed `origin/stable` `b101cd00`)

The deployed tree equals the approved head `ee040d8` (#139) first read here except for the version stamps, compared file by file with the GitHub compare API on 2026-11-24.

- **One first sign-in apply for every door** (F299): `services/users/signupIntent.js` `applyFirstSignIn` is the ONLY
  writer of `custom:sID`. Password, the sign-in code, Google, LinkedIn, One Tap, the AI connection and the Register
  finish all go through it. It takes a hold on the account's `signup_intents` row, re-reads `custom:sID` under it,
  records the business or seat before Stripe, passes the idempotency key `vivreal-first-signin:<row _id>`, takes back
  only what it made on a failure, and resumes a dead request's work. A second request while one applies answers 423
  `signupInProgress`. The SSO door keys on the id token's own `cognito:username`, never the first user found by address.
- **The two-step sign-up and the name hold** (F191, design `design-signup-path.md`): a brand new account back from a
  Register trip with no business is held, with no Stripe, business, lead or welcome: Main answers
  `202 { challenge: 'BUSINESS_NAME', challengeId }` and keeps the session sealed in `signup_name_holds` (1800 s TTL).
  It holds only a request carrying `codeVerifier` (the release C portal's PKCE sign-in), so an older portal never sees a
  202. `POST /api/user/loginSSO/business` finishes it once (410 `signupHoldExpired`, 409 `BUSINESS_NAME_TAKEN`, 400
  `badGroupCode` or `atGroupQuota`, 423 `signupInProgress`). A Google first sign-in adopts the typed business name
  (F493). **Rollback order: roll the portal back before Main**, never Main below this line while the release C portal
  is live: that portal sends `codeVerifier` and `signupFlow`, which the older validator refuses (400), so every Google
  and LinkedIn sign-in would fail.
- **An email-shaped username is refused** (F545): `/[^\s@]@[^\s@]/` before any read, and Cognito's email-format
  SignUp refusal, both answer 400 `usernameIsEmail`.
- **Our own sign-up funnel** (F469, design `design-signup-funnel.md`): `POST /api/signup/steps` takes the Register
  page's two steps from the browser (text/plain, always 204); `signup_step_counts` holds hourly totals with no
  identity (capped at 600 a key an hour) and `signup_funnel_events` one `signup_submitted` row per request with
  `confirmedAt` stamped at the first confirmed sign-in; `leads.signupKind` is `create` or `join`. No address,
  username, name, code or IP on either; kept 400 days; every write best effort. VR_Secure_API's marketing funnel route
  reads them; EventHandler adds the `site_live` step.
- **The email change recovery** (F298, F314): the sign-in recovery runs, before the businesses are read, whenever an
  unexpired record for this username names the verified address.
- **The social staleness digest skips a Facebook connect waiting on a Page** (F621 M1): `frozenSocialChannels` skips
  an account whose `socialProfile.noPagesGranted === true`, so the digest never lists it.
- **The takeover signal and alarm** (F471, F312): the read is aborted at 1 s, but its real cap is about 1.5 s while
  Cognito throttles; the alarm reads 5-minute periods so each High pages.
- **Tracing** (F568): `src/lambda.js` opens one `http.server` transaction per request (`Sentry.wrapHandler` opens
  none, since nothing preloads the SDK), and a `tracesSampler` answers the stack's `SENTRY_TRACES_SAMPLE_RATE`.

## Release B, v2.20.0 (live 2026-11-17, read at `origin/stable` `92af375`)

- **The emailed sign-in code** (DC-B3, CLAUDE.md "Sign-in code"; `src/hbcreations/services/users/signInCode/`). After a password sign-in passes Cognito, the gate reads the mode from SSM `<ssm-prefix>/main-api/signin-code-mode` (`off`, `shadow`, `on`; missing, invalid or unreadable read `shadow`) and the sign-in's risk from `AdminListUserAuthEvents`. A code is due when the risk is `High` or the password is known leaked and the account is old enough (CLAUDE.md names the age). `off` reads no risk and signs in as before; `shadow` logs `signin.code.would_challenge` and signs in as before; `on` holds the sign-in in `Vivreal.signin_challenges`, sealed with a key only the answer's `challengeId` carries, emails the code (template `signin-code`) and answers `202 { challenge: 'EMAIL_CODE', challengeId }`; `POST /api/user/login/code` finishes it with the normal 200 body, or answers `400 codeMismatch` or `410 codeExpired`. Read the live mode from that parameter when it matters, with a read that names only the name and the value (`MSYS_NO_PATHCONV=1 aws ssm get-parameter --name <ssm-prefix>/main-api/signin-code-mode --query 'Parameter.[Name,Value]'`, since the name starts with `/` and Git Bash would rewrite it); never assume it from this skill. An error answer means the mode is UNREAD, never `shadow`: the code's own fallback to `shadow` is not evidence of the value stored.
- **The code store and its limits:** a held record takes `MAX_TRIES` wrong codes and lives `CODE_LIFETIME_MS` (both in `signInCode/release.js`; ten minutes). The record is refused at that age whatever the TTL index has done, and the TTL index on `createdAt` is built by `scripts/build-indexes.js --build` at release B's BR-35b.
- **Never a block:** both reads are time-bounded (review B1), a risk that cannot be read logs `signin.code.risk_unread` and signs in as before, and the demo claim's sign-in is never held.
- **"Too many tries":** every WAF rate rule blocks with a 429 whose body is Main's own `{"errorCode":"tooManyAttempts"}` (`waf-template.yaml`, MA-367), the code the portal already words; the CORS headers that make it readable in a browser are Gotchas, below.
- Also live: CORS allows `https` vivreal.io origins only (MA-CO1, Gotchas); the access log carries the request path after `resourceId` (MA-342); a Joi 400 escaping a controller is a warn line, never a Sentry capture (MA-363); a new alarm is created with its actions off until proven (MA-343, `vivreal-infra:vivreal-observability`).
- **v2.21.0, the rest of release B (live 2026-11-19, read at `origin/stable` `6055f905`, merge `19768877`).** Node 24 and the workload permissions boundary on every role (#136). #137: the WAF 429 headers (Gotchas), at most five codes per account an hour with a 429 `tooManyCodes` past it, a code that cannot be sent letting the person in with an alert (F386), and a narrower count for the takeover alarm (F421). `VR-Main-API-sign-in-code-send-failed` was created with its actions on, inside the same deployment.
- **Still its own release B step:** the code's TTL index (BR-35b, not run on 2026-11-19). The portal's code screen is live since portal v0.45.0, and its words for `tooManyCodes` since v0.46.0.

## Patterns

- **Handler → Service → Model.** API layer Joi-validates, calls service, sets `req.resData = {status, response}`. `handleHBRoutes()` connects DB, runs handler, catches errors. 500s never leak stack traces.
- Auth flow: signup, Cognito `SignUpCommand`, verify, then login returns JWTs. Login (standard and SSO) mints `ctxPayload.dbKey` by **reading the stored placement**: `resolvePlacement(group)` from `@hillbombcreations/tenant-db/placement`. There is no tier mapping and no fallback. A group projection that drops `dbKey` makes it THROW rather than silently reroute, which is the entire point of the package. `deriveDbKey()` is deleted. If you find it, or `databaseDict[group.tier]`, or any inline tier-to-database ladder, that is the bug, not the pattern.
- **featureFlags now returned in the login group payload**, it was missing from `handleSettingUpGroups`' per-group whitelist, so `AuthContext.groups` arrived with `featureFlags` undefined on every login and every client-side gate evaluated false (`useAgentAccess`, the AI assistant was invisible to EVERY group, including Mongo-enabled ones; the Group-page toggle only appeared to work because it patched AuthContext in-session). Both projections fixed (`userLoginService` + `userLoginSSO`).
- Models: `inquiries`, `groups` (now from `@hillbombcreations/schemas`), `leads`, `emailEvents`, `suppressions`, `dataDeletionRequests`, claim tokens (`claimTokenSchema`), and `signinChallenges` (`signin_challenges`, release B).
- **Quota gates (`@hillbombcreations/tier-quotas`)**: `handleSettingUpGroups` (login bootstrap) serializes entries/seats/apiCalls/cdnBytes from `getTierQuotas(tier)`. `addUserToGroup` + `checkRegisterValue` (signup seat gate) check **package seats with a >0 sentinel guard**, a bare `>=` against enterprise `seats: -1` would block every join. **Stored-value-wins** for seat/entry quotas (grandfathering) with tier-default fallback; api/cdn quotas are package-authoritative. `isUnlimitedQuota` v3 = `value < 0` and needs its `=== 0` guard so free-tier `agentActions: 0` doesn't divide-to-Infinity into a spurious over-quota nag.
- **Owns the `leads` collection** in mainDb `Vivreal`. Lifecycle fields `activated`/`activatedAt` are written CROSS-SERVICE by VR_CMS_API (first content create) and VR_Secure_API (site launch); join key = lowercased email. Beware: Mongoose setters don't apply to query filters, lowercase emails yourself in filters.

## Gotchas

- **`errorHandler` is correct only in CONTROLLER position** (it sets `req.resData` and always calls `next()`): router-level middleware must write its own response, or the gate fails OPEN while still logging (VR_Client_API's `frozenCheck` once served frozen accounts a 200 this way). Test a gate by the status on the wire, never by "errorHandler was called".
- **A handled 4xx/5xx is a SUCCESSFUL Lambda invocation** under serverless-express, so `AWS/Lambda Errors` never moves. Alarm on a log literal the code emits on every failure exit, paired with an API Gateway 5xx alarm for throttled requests that never ran.
- **CORS is an allowlist, not wide open** (`src/allowedOrigins.js` at `origin/stable`, release B MA-CO1): `https://vivreal.io` and any `https://` subdomain of vivreal.io, with credentials; a request with no `Origin` passes. Both CORS layers (`cors()` in `app.js` and `enableCors.js`) read that one list. A WAF answer carries none of it (below).
- **Mongo is one client per process now**, built by `@hillbombcreations/tenant-db`'s `createMongo` (`src/shared/mongo.js:4`, `appName: 'VR_Main_API'` at `:40`) and shared by `scripts/db.js`, `services/campaigns/campaignDb.js` and `notificationConsumer/db.js`; tenant databases are `useDb` views, with no eviction on `readyState` (`src/hbcreations/scripts/db.js:1-17`). The old `maxPoolSize=10` figure is gone: no `maxPoolSize` literal remains under `src/`, so read the pool from the package default. See `vivreal-atlas-topology`.
- **Secrets Phase 2 is done**: every Lambda resolves config via CloudFormation dynamic references from `<secret-prefix>/main-api` + `<secret-prefix>/stripe` + `<secret-prefix>/social-oauth` (Secrets Manager) and SSM `<ssm-prefix>/*`, **any `hb-api-secrets` reference is now wrong**. The old hardcoded Stripe live key (`createUserService.js`/`checkUserExistsEmail.js`) and repo-root `googleAppJSON.json` are gone.
- arm64-only Lambda layers (x86_64 extension → `Extension.Crash`).
- Coverage gate: 100% lines/statements/functions, 85% branches.
- **errorHandler forwards `err.code`** as `errorCode` on non-5xx responses. Error bodies here are **bare JSON strings**, not the standard `{success,data}` envelope, the portal's manual `user/login` route now unwraps them via `extractUpstreamError()`/`extractUpstreamDetail()` (login error branches like badUsername/incorrectPassword were DEAD in prod before this).
- **Two auth bypasses closed**: quota seat gates now DENY on a 0-seat quota instead of admitting everyone (was fail-open); the Meta callback auth gate's prototype-key bypass is closed (`provider='toString'` used to resolve to `Object.prototype.toString`).
- ESLint adopted + a husky pre-push gate (lint, then `nyc` against `package.json`'s declared thresholds); the temporary `.coverage-floor.json` ratchet was deleted once the thresholds were met. No GitHub Actions test workflow exists here, so the hook is the only automated gate before merge (Main CLAUDE.md, The gate).
- ⚠️ **Tests can send REAL emails**, `queueEmail` is not stubbed in the test suite; never run the full suite against a prod `.env` (this has fired ~140 real sends before). Never copy a prod `.env` into a backend test worktree.
- The consolidated prod-bug punch list (portal + all backends, fixed vs still-open) lives at `Vivreal_Portal_Mobile/docs/projects/portal-frontend-testing-strategy/prod-bugs-found.md`.
- **The pre-push cannot pass on a machine with a `.env`:** a config test re-reads it through dotenv. Push from a clean worktree.
- A separate WAF stack (`waf-template.yaml`, its own deploy workflow) fronts the API, with a much tighter rate ceiling on the one route that mails a stranger; a WAFv2 `Description` over 256 characters fails the deploy silently.
- **The WAF's 429 is unreadable in a browser until it names CORS headers** (release B live walk M1, 2026-11-17). Each rate rule blocks with a `CustomResponse` (429, body key `tooManyAttempts`), which REPLACES API Gateway's answer, so it carries none of the API's CORS headers: the browser reads it as a network failure and the portal tells a blocked person to check their connection. A preflight blocked by a rate rule hides the answer too: the portal's `publicAxios` sends `X-App-Source`, so every call is preflighted, and a preflight answered with a 429 fails in the browser whatever headers it carries.
  - Since v2.21.0 (its WAF stack deployed 2026-11-19, `waf-template.yaml` at `origin/stable` `6055f905`) every rate rule's 429 names `access-control-allow-origin: https://vivreal.io`, `access-control-allow-credentials: true` and `vary: Origin`, and `RegisterCheckRateRule` and `SupportMailerRateRule` do not count an exact `OPTIONS` (an `OPTIONS` never reaches either route: `cors()` answers it first); `PerIpRateRule` still counts it. Read `waf-template.yaml` at `origin/stable` before saying which state is live.
  - A WAF cannot echo the request's `Origin`, so the one origin it names is the only one that can read a 429: the portal also answers on `https://www.vivreal.io/app`, where a 429 stays unreadable.
  - Every custom response a browser can reach names `access-control-allow-origin`, `access-control-allow-credentials` and `vary: Origin`; custom responses and their headers add no WAF cost. A walk row for a WAF rule sends the app's real `Origin` (`https://vivreal.io`), on the call and on its preflight, and compares the 429's `access-control-allow-origin` with it byte for byte; a read with no `Origin` cannot tell whether a browser accepts the answer. The fleet-wide form is `vivreal-infra:vivreal-observability`, "Edge".

## Deploy model: release train

Prod serves `stable`, never `main`. The shared model (dispatched cut and promote, the weekly crons retired 2026-11-04, backport as a patch, rollback needing a manual `lambda_api.yml` run) is in `vivreal-infra:vivreal-lambda` `references/deploy.md`; this repo's runbook is `docs/RELEASE.md`.

## Lambda and MongoDB checklist (ported from the `main-api` expert agent, 2026-10-20)

The expert agents are retired (2026-10-28), so the review checklist they used to carry lives
here. Query rules (tenant scoping, the mainDb `_id`
lookup, the `publishDate` and `archived` filters) live in `vivreal-knowledge:vivreal-db`, and
packaging and limits in `vivreal-infra:vivreal-lambda`; they are not repeated here.

### AWS Lambda best-practice alignment

- Reuse SDK clients across invocations (`aws-sdk` v3 clients should be top-level, not per-handler).
- Cold-start: every function is its own cold-start path, don't share global state across them. **No aliases in this stack**: API Gateway invokes the function directly, so `$LATEST` IS production here (the opposite of VR_Secure_API's HTTP functions).
- Bundle size: webpack should tree-shake `aws-sdk` v3 modular imports. Verify the build output.
- Memory: Express Lambda runs at 1024 MB by default, flag any `Buffer` allocations in request paths.
- Timeout: Cognito verification can hit 30s timeout under JWKS rotation, ensure retries with exponential backoff.

### MongoDB consistency & performance

- Write paths: user creation (verify it uses `findOneAndUpdate` with `upsert: true` and `setOnInsert` to avoid race conditions on duplicate signups), the email spine (`emailEvents` claim-first inserts, `suppressions`, `leads`), and the claim flow (`claimTokenSchema` model, `services/claim/`).
- No multi-document transactions are needed, flag any unnecessary `session.startTransaction()` calls.
- Index audit: `email`, `cognitoSub`, `stripeCustomerID` should all be unique-indexed.

## Facts moved from the retired expert agent (2026-10-28)

- Cognito JWT verification via `aws-jwt-verify`, version mismatch with Lambda runtime causes silent auth failures.
- Pino logger initialized per-handler, duplicate transports leak memory across warm invocations.
- **The login payload carries `sub` (2026-10, v2.12.0).** It never did before, so every portal per-user check that compared against `sub` failed; and the signup duplicate-email and duplicate-username guards never fired until the same release.
- **Meta data deletion and deauthorize now purge for real.** A Meta deletion invokes VR_CMS_API's invoke-only `/tenant/integrations/purgeAccount` (scoped invoke grant) so the synced posts AND their pictures go; a pending deletion request is re-driven rather than stranded, a groupId-only row is marked for review because it cannot name what it owes, an empty account list no longer reports a completed purge, and the deletion backlog is alarmed.
