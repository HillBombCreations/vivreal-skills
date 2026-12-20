---
name: vivreal-site-deploy-pipeline
description: 'Use when reasoning about how a customer SITE goes live and gets updated: the Deploy-Site Step Functions pipeline (Vivreal_EventHandler: seedCollections, attachHost, markSiteLive), the one shared site server that has served every customer site since release E (no per-site Amplify app, branch or build), a refresh as a `site.updated` version bump, the four-dispatch Templates release (build-idle, release-frontdoors, the fleet diff, flip), the two front-door Amplify apps, the domain purchase and transfer-in sagas, and what to check when a site is stuck or "my Templates/renderer change is not on a live site". Triggers on: site deploy, Step Functions, Deploy-Site, attachHost, seedCollections, markSiteLive, redeploySite, site refresh, site.updated, shared site server, promote-stable, flip, release to customer sites, renderer not showing on site, domain transfer, front-door app, Amplify.'
---

# Vivreal Customer-Site Deploy Pipeline

How a site goes from "create" to "live on its address", and how a change reaches it. This is the AWS orchestration / **deploy-plumbing** view. For the site **product/data/authoring model** (pages, formats, site values, chrome, the publishDate gate, Studio↔live parity) see `vivreal-sites`. For EventHandler repo internals see `vivreal-eventhandler-knowledge`, for Templates internals see `vivreal-templates-knowledge`.

**Since release E (the hosting move) nothing is built per site.** Every customer site is served by one shared site server that renders a site at its version, so there is no per-site Amplify app, GitHub branch or build (EventHandler `CLAUDE.md` at `origin/main` `0b27999`; VR_Secure_API `src/shared/redeploySite.js` at `origin/stable` `8a3b3291`).

## The pipeline (AWS Step Functions, one Lambda per state)

State machine = Deploy-Site (`Vivreal_EventHandler/docs/ops/deploy-site-state-machine.asl.json`):

```
SeedCollections → AttachHost → MarkLive        every task's failure is caught to MarkFailed
```

Its one starter at Secure `origin/stable` is `src/createSites/services/deploySite.js` (`POST /api/deploySite`, and `instantiateTemplate` for a template site); the domain sagas start from `src/billingAndSubscription/services/domainPurchase/`. EventHandler's `CLAUDE.md` still lists five Deploy-Site call sites; that list predates release E (the same `StartExecutionCommand` search at Secure stable finds the domain-purchase starts and `deploySite.js` only).

- **`seedCollections`** (front state) inserts the collection groups and default objects straight into the tenant DB (mainDb plus tenant DB, `@hillbombcreations/schemas`, no CMS create endpoints), and writes `pages`/`collectionGroups`/`integrationsUsed` back to the site doc. Failure → `markSiteFailed`; partial seeds are cleaned by `VR_Secure_API/deleteSite`.
- **`attachHost`** gives the site its address. Its register row (`Vivreal.site_addresses`, `_id` the lowercased host) must be `active` for this site and group; a vivreal.io name rides the wildcard tenant, and a custom domain gets its tenant through `ensureDomainTenant` in process, except a purchased domain whose ACM certificate is not ISSUED yet: ensure creates nothing and answers `tenantName: null`, and the purchase saga's `PollTenantReady` creates the tenant once the certificate is ISSUED. Refusals are named, in owner-visible words.
- **`markSiteLive`** writes `deployment.status: live` and `domainInformation.live_url`, pushes the owner notification, sends one IndexNow `cover` and asks for the site's tile. **`markSiteFailed`** writes `failed`, `failureCode` and `failedAt`, and pushes the notification. The broadcast steps are `broadcastDeployStatus`'s `DEPLOY_STEPS`: `seeding`, `associating_domain`, `live`.
- **No Deploy-Site step reads a GitHub token, creates an Amplify app or polls a build** (pinned by EventHandler `test/unit/deploy-site-reshape.test.js`). The old channel-assign, Amplify-create and build-poll states are gone, and with them the 255-character Amplify `accessToken` failure.
- **Domain acquisition is two SEPARATE state machines**: the domain-purchase saga (`docs/ops/domain-purchase-saga.asl.json`, newly registered domains) and the domain-transfer-in saga (`docs/ops/domain-transfer-saga.asl.json`, D3, charge-before-transfer, hourly poll loop, own `deploy-domain-transfer-saga.sh`; transfers keep the customer's nameservers verbatim and create no hosted zone, terminal status `transferred` not `live`).

### State machine is NOT in IaC
**The state machines move only on a MERGE (EventHandler H11).** `serverless.yml` deploys no state machine; `.github/workflows/lambda_api.yml` applies all three ASLs from `docs/ops/` (and the execution role's inline policy) through `scripts/update-state-machine.sh`, `deploy-domain-purchase-saga.sh` and `deploy-domain-transfer-saga.sh`. A laptop `serverless deploy` leaves them as the last merge left them, so an ASL edit is a silent no-op and a new step is uninvokable. `npm run check:state-machines` is the read-only drift check. CI deploys with `--stage site-deployment`, so the step Lambdas are `vh-site-deployment-<step>`. The Deploy-Site state machine pre-dates the serverless setup; VR_Secure_API invokes it by a static ARN (`STATE_MACHINE_ID`, `hb-api-secrets` is RETIRED; secrets Phase 2 moved everything to `<secret-prefix>/*` Secrets Manager + `<ssm-prefix>/*` SSM, and the ARN also resolves from an SSM param EventHandler reads as `DEPLOY_STATE_MACHINE_ARN`). **Console edits are drift and get clobbered.**

## How a site is served

- **One shared site server** (Templates' `infra/vivreal-sites-origin.yaml`, two slots, blue and green) behind the multi-tenant sites distribution (EventHandler `infra/vivreal-sites-edge.yaml`). It resolves each site per request through the Client API resolver, so nothing writes an `API_KEY`, `SITE_ID`, collection ids or a Stripe key into any site environment.
- **Only the two front doors keep their own Amplify apps** (the marketing site and the help centre, `FRONT_DOOR_APPS` in EventHandler). The daily `siteStateAudit` reads their environments and never writes them.
- **The old per-site apps sit idle** with autobuild off until the cleanup deletes them, and `stable` holds code they cannot run. **Never start a job on a site app** (vivreal-hq `docs/projects/scalable-site-hosting/design.md` 8.4).
- **A base path site** (the help centre under `vivreal.io/help`) is the help front door, `vivreal-help-path`, built from the same Templates `stable` with `SITE_BASE_PATH=/help`; vivreal.io's front door sends `/help*` to it, and help.vivreal.io forwards every address there with one redirect. Detail: `vivreal-knowledge:vivreal-templates-knowledge`.

## Saves and refreshes

- **A save or a publish refreshes; it never builds.** Secure's `src/shared/redeploySite.js` (the portal's `POST /api/redeploySite`, `deploySite`'s answer to a failed site, and the agent after its site tools save) emits `site.updated`; the webhook worker moves the site version (`src/webhookDelivery/services/siteVersion.js`), and the next request renders it. A refresh writes NO status and answers the stored `{ deployment: { status } }`.
- **Retired in release E:** `siteRebuildSweeper`, `liveRebuildSweep`, the go-live rebuild and its retry queue, the environment rebuild (`updateSiteEnvVars`), and the per-site revalidate webhook rows. A domain going live sends one `site.updated` (change `domain-live`) instead of a rebuild.

## Releases: four dispatches of `promote-stable.yml` (release E)

**Merging `Vivreal_Templates` `main` changes no site.** A release is four dispatches from `main`, in order (the workflow's header at Templates `origin/stable` `e05f912`):

1. **`build-idle`** builds the release commit on arm64, packs it and publishes it into the IDLE slot; the live slot is untouched.
2. **`release-frontdoors`** refuses unless every old site app built from this repository has autobuild off on `stable`, fast-forwards `stable` to the commit, and starts the two front doors' builds pinned to it.
3. **The classified full-fleet diff** of the idle slot against the live answer (`scripts/fleet-diff.mjs`), run by the release engineer, not in Actions (P-no-long-ci); an owner reads its sorted list, and its sha256 and the idle code it records are the flip's inputs.
4. **`flip`**: a parameter-only stack update that moves `LiveSlot`. Rollback is `flip-back`, with no build.

A dispatch from any branch but `main` is refused before the AWS role is assumed. The per-app fan-out (`scripts/fleet-build.mjs`), the build tiers and `demo-catchup.yml` no longer exist at `origin/stable`.

So: renderer change → publish the renderer package → bump the exact pin on Templates `main` → merge → the four dispatches → live. (The renderer publishes via its own CI on push to its `master`.)

- The old "Sync main to site branches" workflow, per-site branches, `/sync-templates`, and the `templateSyncWebhook`/`POST /createBranch` endpoints in VR_Secure_API are all **deleted**.

## Debugging a stuck / wrong site

- **Stuck before `live`** → inspect the Step Functions execution for the failed state: `seedCollections` (the seed), or `attachHost` (its named refusal; a purchased domain waits for its certificate and the purchase saga's `PollTenantReady`).
- **A first build that never finished** (release D, F682, VR_Secure_API at `06dcad9b`; deployed with D1 in dryRun; marks failed only after lane B sets `first-build-timeout-mode` on): Secure's scheduled job `src/firstBuildTimeout/` ended a stuck first build `failed` at its bound (retired in release E, next bullet; the worker's failure queue, `src/instantiateTemplateWorker/dlqConsumer.js`, still stops a first build) (one place for the bounds, `rules.js`, each re-applied in its compare-and-set write) and notifies the owner, so a first build no longer sits `deploying` for ever; a stopped first build frees its plan place (`planCountedSites.js`). A re-run that would overwrite owner edits is refused by the build fingerprint.
- **A Deploy-Site re-run started by hand re-stamped nothing, so that timeout job failed the site mid-build** (release D, L-D-69). A hand re-run of one site's deploy with its last input (SITE-RERUN, 12-05) left the deployment's start time as it was, so Secure's timeout job marked the site failed by its rule J4 while the build ran, and the "stopped" alarm went to ALARM. Release E retired the job and its rules with the per-site build (Secure `c4e59db2`, F682-FLIP; at `origin/stable` `8a3b3291` there is no `src/firstBuildTimeout/`, and `src/shared/firstBuild.js` says so), so a hand re-run no longer meets it. A site is refreshed through Secure's `POST /api/redeploySite` (`src/shared/redeploySite.js`: a version bump that writes NO status), and a failed site with an Amplify app is brought live by the reviewed bring-live one-shot, never a refresh and never a hand re-run.
- **`failed`** → `markSiteFailed` ran (or, for a first build, the instantiate worker's failure queue); read `failureCode`, the execution input/output and the failing state's logs.
- **"My Templates/renderer change isn't on the live site"** → either (a) it merged to Templates `main` but the release never ran or never reached `flip` (merging main alone releases NOTHING), (b) the renderer package wasn't published/bumped, or (c) for a front door, its `release-frontdoors` build has not finished.
- **"Content created in portal missing on site"** → that's the publishDate storefront gate, not the deploy pipeline, see `vivreal-db`.

## Amplify and Route 53 traps

- **The superseded help app is tagged `vivreal:buildTier=forward`** (release D, F777 retag; hq `packages/fleet-ops`
  at `686415fc`) (ships in release D; live once that step's deploy is proven): it serves no site, so the fleet tools' `--missing` list leaves it out; an untagged live app with no
  key is still listed. Read the tag on the app before you trust that (the retag is an after-deploy step).

- **An Amplify app's name and the subdomain it serves are independent.** Build URLs from the app's
  domain association, never its name: a URL built from the name answers curl 000 and reads as an
  outage.
- **Amplify environment-variable maps REPLACE, never merge.** A partial write wipes every other
  key: read the whole map into a file without printing it (names only in a transcript), change
  one key, and write the whole map back. A variable also needs a buildspec copy line to reach the
  build.
- **Never spend a build to learn what the data knows.** Builds cost money and are the slowest probe
  there is; check a content change against the routing model with a free database read before
  triggering any deploy.
- **Route 53 allows 5 requests a second for the WHOLE account,** shared with this pipeline, and
  this account's Amplify domains-per-app quota is 40, not the documented 5.
- **After a zone's wildcard points at one distribution, a covered name's rollback is fix-forward**
  (release E, L-E-45): re-adding the alias to its old Amplify app fails and leaves the name dead;
  delete the exact record and let the wildcard answer (`vivreal-infra:vivreal-observability`, Edge).

## Sources of truth

`Vivreal_EventHandler/CLAUDE.md` at `origin/main` (pipeline internals, the sites edge), `Vivreal_Templates/CLAUDE.md` and `.github/workflows/promote-stable.yml` at `origin/stable` (the shared server and its release), VR_Secure_API `src/shared/redeploySite.js` and the `createSites` section of its `CLAUDE.md` at `origin/stable`, and vivreal-hq `docs/projects/scalable-site-hosting/design.md` (the hosting design).
