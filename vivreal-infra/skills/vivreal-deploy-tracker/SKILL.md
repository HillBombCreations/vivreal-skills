---
name: vivreal-deploy-tracker
description: 'Use to actively CHECK the live deploy status of a customer site, is it pending/deploying/live/failed, which Step Functions state is it stuck or failing in, and what does Amplify say. Drives AWS (Step Functions + Amplify) and the sites.deployment doc to pinpoint a hung or failed deploy. For how the pipeline WORKS (the design), see vivreal-site-deploy-pipeline; this skill is the active runbook for tracking a specific deploy. Triggers on: deploy status, is the site live, site stuck pending, why did the deploy fail, track deployment, check amplify build, step functions execution for site, deployment status of <site>, createAmplifyApp ValidationException.'
---

# Vivreal Deploy Tracker: active site-deploy status check

Tells you, for a given customer site, **where its deploy actually is right now** and
**why it's stuck/failed**. Read-only AWS + Mongo. For the pipeline design (state order
the promote-stable release flow, env-var injection) read `vivreal-site-deploy-pipeline`; this is the runbook for
checking ONE deploy.

**Region:** `us-east-1`. (Exception: the Example Grain Co app lives in a separate AWS account, us-east-2, profile `examplegrainco`.) **State machine:** `Deploy-Site` (`hb-api-secrets` is retired, the ARN resolves from `<secret-prefix>/*` secrets / the `<ssm-prefix>/*` SSM param EventHandler reads as `DEPLOY_STATE_MACHINE_ARN`).
**Ordered states** (typos are REAL, do not "fix" them; Wait/Choice states show up in `get-execution-history`):
`SeedCollections → CreateGithubBranch → CreateAmplifyApp → StartAmplifyDeploy →
WaitBeforeCheck (30s) → CheckAmplifyDeploy → DeployComplete? → GetDefaultUrl →
AssociateDomain? → AssociateDomain → WaitBeforeCheckingDomain (30s) →
CheckDomainAssociation → DomainAssociated? → MarkLive | MarkFailed`.

## Inputs you can start from
A group key / site key / site name, a `sites._id`, or an Amplify `appId`. Resolve to the
`sites` doc first (it carries `deployment.appId` + `deployment.status`).

## Procedure

### 1. Read the site's recorded deploy state (Mongo, read-only)
Use the `vivreal-db` skill to connect. The `sites` collection lives in the **tenant DB**
named by the group document. **Read `group.dbKey` from `Vivreal.groups`.** Do not compute it
from the tier: that ladder is deleted everywhere, and a tenant database is a placement, not a plan.
```
sites.findOne({ groupID: "<gid>" })  // or { key: "<siteSlug>" }, scoped by groupID
  → deployment: { status, message, errorMessage, updatedAt, appId }
```
- `status: live` → done. Report the `domainInformation.live_url`.
- `status: failed` → `markSiteFailed` ran; `deployment.message`/`errorMessage` has the reason. Go to step 2 to find the failing state.
- `status: deploying` (in-flight; `pending` is never written) → in flight or stuck. Go to step 2. Note: an env-var rebuild's doc + socket vocabulary is `queued` before the SFN advances `deploying` → `live`|`failed`.
- **Triage branch, completion orphan:** status `deploying` + a SUCCESSFUL Amplify job + NO matching SFN execution = a pre-2026-07-29 completion orphan (a redeploy or env-var rebuild via the old direct Amplify StartJob, which had no terminal-status writer), NOT a stuck state; the doc will never self-correct (observed: cobaltcrumbsmoke, >1 day). Both paths now StartExecution the SFN, so new occurrences shouldn't appear.
- `status: sync_conflict` → **legacy value only**, the template-sync webhook that wrote it was deleted in Phase 2 (2026-07-15); nothing produces it anymore. If seen, it's a stale doc from before the shared-`stable` migration.

**No shortcut tool.** Steps 1 and 2 are the read-only route: the `sites` read above and the
`aws stepfunctions list-state-machines`, `list-executions` and `get-execution-history` reads below. For a
dispatched check, send `vivreal-principal:researcher`, which runs the same two steps. Never invoke a
`vh-site-deployment-*` Lambda to check a deploy: the two check steps write the site's deployment fields.

### 2. Find the Step Functions execution and its current/failed state
```bash
SM_ARN=$(aws stepfunctions list-state-machines --region us-east-1 \
  --query "stateMachines[?name=='Deploy-Site'].stateMachineArn" --output text)
# most recent executions (match the one whose input has this siteId/groupID)
aws stepfunctions list-executions --region us-east-1 --state-machine-arn "$SM_ARN" \
  --max-results 20 --query "executions[].{name:name,status:status,start:startDate}" --output table
# then, for the matching execution:
aws stepfunctions get-execution-history --region us-east-1 --execution-arn "<exec-arn>" \
  --reverse-order --max-results 25 \
  --query "events[?contains(type,'State') || contains(type,'Failed')].[type,stateEnteredEventDetails.name,executionFailedEventDetails.cause]" --output table
```
- The last `*StateEntered` with no following `*StateExited` = where it's **hung**.
- A `*Failed` / `TaskFailed` event = where it **broke**; the `cause` is the error.
- Map the state to its meaning:
  - `seedCollections` stuck/failed → CMS seeding hit the 29s/30s budget or a create endpoint errored (partial seeds get cleaned by `VR_Secure_API/deleteSite`).
  - `createGithubBranch` failed → despite the name it no longer forks a branch (Phase 2: channel assignment only, resolves `CHANNEL_BRANCH || 'stable'`), a failure here is config/env, not GitHub.
  - `createAmplifyApp` failed → no Amplify app/job exists yet, so step 3 shows nothing. The canonical failure is an opaque `ValidationException`: the GitHub installation token blew Amplify's 255-char `accessToken` cap (GitHub's 2026 stateless rollout mints ~520-char tokens). `getInstallationToken.js` forces the classic ~40-char format via `X-GitHub-Stateless-S2S-Token: disabled` and throws if a minted token exceeds 255 chars, a throw here means GitHub likely sunset the override, and EVERY new-site deploy fails until it's addressed.
  - `checkAmplifyDeploy` stuck/failed → the Amplify build itself, go to step 3.
  - `checkDomainAssociaion` (SIC) stuck → Route53 domain association not complete yet.

### 3. Check the Amplify build (when the Amplify states are implicated)
Use `deployment.appId` from step 1.
```bash
aws amplify list-branches --region us-east-1 --app-id "<appId>" \
  --query "branches[].branchName" --output text
aws amplify list-jobs --region us-east-1 --app-id "<appId>" --branch-name "<branch>" \
  --max-results 5 --query "jobSummaries[].{id:jobId,status:status,reason:statusReason}" --output table
# for a failed job, get the failing step:
aws amplify get-job --region us-east-1 --app-id "<appId>" --branch-name "<branch>" --job-id "<jobId>" \
  --query "job.steps[].{step:stepName,status:status,reason:statusReason}" --output table
```
- A `FAILED` job step (usually `BUILD`) with its `statusReason` is the root cause. The canonical
  failure is a private-package install failure on `npm ci` for `@hillbombcreations/*`, a `403
  "Permission ... not allowed to Read organization package"` when the build env's `NODE_AUTH_TOKEN`
  is missing/stale (`createAmplifyApp/index.js`; see the GitHub Packages note in the
  package-update skill). Also possible: a missing/stale `API_KEY`/`SITE_ID` (the env vars
  `createAmplifyApp` injects, note it does NOT inject `BUCKET_NAME` or collection-group IDs), or a
  renderer/Templates build break.

### 4. Report
- Current `deployment.status` + `updatedAt`.
- The Step Functions state it's IN or FAILED at, with the failure `cause`.
- If Amplify-related: the job status + failing step `statusReason`.
- One-line root cause + the next action (re-run `createSites` after fix, run promote-stable, wait on Route53, etc.).

## A green workflow is not a deploy

(For a BACKEND release or a stack change, VR_CMS_API, VR_Secure_API and the rest, use
`vivreal-deploy-proof`, which carries the full method: health SHA, aliases, the failures that leave
no stack events, and deploy-role refusals. The summary below applies to both.)

**The most common wrong answer in this whole area.** A CI run finishing green means the workflow
finished, not that anything shipped. A CloudFormation deploy can succeed as a **no-op**: the change
set is built from the resolved template, so a comment-only or description-only edit produces an
empty change set that is silently skipped and the stack keeps its old body. Caught live here by
reading the template back after a "successful" deploy.

**Prove a deploy the same way every time:**

1. **Baseline first.** Record the stack's `LastUpdatedTime` (and `CodeSha256` for a function)
   BEFORE you trigger anything. Without a baseline, "it says UPDATE_COMPLETE" is satisfied by a
   deploy from last month.
2. **Wait for it to move AND go terminal.** A status ending `_IN_PROGRESS` is not an answer.
3. **`UPDATE_ROLLBACK_COMPLETE` is also moved-and-terminal.** It is a FAILED deploy that satisfies
   every naive check: the timestamp moved, the status does not end in `_IN_PROGRESS`, and the
   workflow was green. Assert the status you expect by name, never "not in progress".
4. **Then assert the new behaviour is in the running artifact.** Download the deployed bundle and
   grep for a marker string from the change. Require the marker to be absent before and present
   after, **and** pair it with a control string already in the bundle counted non-zero on both
   sides. Two markers found without the control means you are grepping the wrong artifact.

**Two traps around the workflow itself:**

- **A rejected `workflow_dispatch` leaves the previous run newest**, so `gh run watch` attaches to a
  run from days ago and returns success. Identify the run by creation time or head SHA, never by
  taking the first row of `gh run list`.
- **A deploy that never ran tests is not evidence of anything.** At least one deploy path here has
  no test step on any branch, which is how a coverage gate sat red and undiscovered.

## Gotchas
- **"My Templates/renderer change isn't live"** is usually NOT a stuck deploy, merging Templates `main`
  releases NOTHING; someone must dispatch the **promote-stable** workflow (main→stable FF), after which
  `fleet-build.mjs` starts release builds for the `live` build tier only. Demo sites catch up in
  `demo-catchup.yml`, which is also the recovery for a failed fan-out; never re-run promote-stable to
  recover. See `vivreal-site-deploy-pipeline`.
- **"Content created in portal missing on site"** is the `publishDate` storefront gate, not the deploy, see `vivreal-db`.
- The state machine is NOT in IaC; console edits are drift. Source of truth is
  `Vivreal_EventHandler/docs/ops/deploy-site-state-machine.asl.json`.
- **Deploy-Site is not the only state machine**, the domain-purchase saga and the domain-transfer-in saga
  (`vivreal-event-handlers-site-deployment-domainTransferSaga`) are separate machines that track `domainOrders`
  not `sites.deployment`. A stuck domain order (e.g. `transfer_pending`, the transfer saga polls hourly over a
  5 to 10 day window) is NOT a stuck site deploy; don't match its executions against a site's deploy.
- All AWS calls here are read-only (`list-*`, `get-*`, `describe-*`). Never `start-execution`/`start-job` without explicit user ask.
