---
name: release-conductor
description: "Use in the main thread when running a Vivreal release or batch: before dispatching more than one agent, whenever a slot frees, when resuming after a cut-off or a usage limit, collecting a GO, running a runbook or a QA walk, working the post-release list, updating the Next Release Picks sheet, recording a lesson, or flipping a live value (agent cap, model, current release). The playbook: read the live values, the slot check that keeps the current release moving, the dispatch shape, owner GOs, walks, records, resume, close-out, where a lesson goes, and the one-line live-value commit. It cites the owner rules by ID (vivreal-hq docs/standards/INDEX.md, detail in process.md) and never restates a live value. Triggers on: release, batch, runbook, dispatch several agents, free slot, agent cap, usage limit, resume an agent, GO, QA walk, post-release list, Next Release Picks, Assigned to, lesson, live value, flip the cap, switch the model."
---

# Release conductor: the main thread's playbook

The owner rules live in vivreal-hq: `docs/standards/INDEX.md` (one line per rule, loaded at
session start) and `docs/standards/process.md` (the rule with its date and detail, same ID). This
skill is the HOW for the main thread and cites those IDs as `P-<id>`. It never states a live value:
the agent cap, the model, the current release, who runs it and where its state lives are keys of
`docs/standards/live-values.md`, and the number you act on is the one printed at session start.

It is for whichever thread dispatches agents: the main thread, or a
delivery-orchestrator run. An agent that dispatches nothing does not need it.

## 1. Before the first dispatch

1. **Fetch the kept hq worktree, then read the live values.** The vivreal-workflow session-rules
   hook is the one copy of the owner rules (hq CLAUDE.md imports none, N-1): at session start and
   at every subagent start, in every repo, hq included, it prints hq `origin/main`'s live values and
   rules index under a first line `Vivreal rules, hq origin/main@<sha7> (vivreal-workflow
   session-rules hook):`. It never fetches, so that copy is as old as the kept worktree's last fetch
   (a `hq fetched ... ago` note says so from 6 hours). So at session start fetch it, and,
   with no agent running (agents read hq through it), move it to the fetched line:
   ```bash
   export MSYS_NO_PATHCONV=1
   GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never timeout 300 git -C "$VIVREAL_REPOS/_wt/hq-main" fetch origin
   git -C "$VIVREAL_REPOS/_wt/hq-main" checkout --detach origin/main
   ```
   If the printed sha is older than the `origin/main` just fetched, or the block is missing, read
   them yourself:
   ```bash
   git -C "$VIVREAL_REPOS/_wt/hq-main" show origin/main:docs/standards/live-values.md
   git -C "$VIVREAL_REPOS/_wt/hq-main" show origin/main:docs/standards/INDEX.md
   ```
   A note `This checkout: docs/standards differs from origin/main` means the hq checkout the
   session started in holds other rules: the `origin/main` copy printed under it is the one that
   holds. A note `This checkout: ... CLAUDE.md still imports the rules` means an hq checkout from
   before the imports were dropped, so the session also loaded that checkout's own, maybe older,
   copy: the printed one wins, and the checkout drops the imports when its owner pulls. A single line saying
   `no rules index could be read` means that hq clone's `origin/main` predates the shared rules and
   no rule was printed: run the fetch it names, then the two `show` commands above. They run in the
   kept hq worktree (shared-standards, "Path resolution"; F641), the main thread's reads too: a
   fetch there moves the refs every hq worktree shares, and nothing runs in the hq clone itself,
   which is an owner's checkout with their uncommitted work.
2. **Read the release state** on the branch the live value `release-state` names, never on `main`:
   fetch, then read `docs/projects/next-release-<X>/progress.md` at `origin/<that branch>`.
3. **Open the sheet** (section 6, `references/sheet.md`) and see what is claimed in Assigned to.
4. **Read `vivreal-workflow:fleet-concurrency`** for the machine-side limits (ports, gates, stash,
   scratchpad, the orphan sweep).

## 1a. The shape of a release: one deployment per repo (P-one-promote, amended 2026-11-18)

The owners' rule (hq `docs/standards/process.md`, P-one-promote, amended 2026-11-18): "it should be
one deployment per repo per release, we validate everything locally and once validate then we
deploy" and "we'll validate locally and if we find defects we fix them and rerun locally until it
passes the valdiation then one deployment per repo". It applies to every plan and every step from
now, the rest of release B included ("Like all these BR23 and BR33 as well"). Only release B's
deployments already made before the owners' decision (hq `decisions.md`, 2026-11-18T16:48:03Z) are
exempt. BR-30's alarm flips and Main's BR-35c and BR-35d rode each repo's one batch; the help move
(a window of reviewed edge one-shots) and the rebuild's pilot and fleet steps (parameter flips) run
after the deployments and are not deployments (item 1). Staging a repo across deployments is an
exception an owner must approve, never the plan's default.

1. **Every repo deploys at most ONCE per release.** Everything a repo needs in the release is built
   into its one batch, one PR: features, fixes, a runtime move, alarm actions, a help or site move,
   IAM conditions. A find mid-batch joins that repo's PR as another commit. Parameter and data
   flips, one-shots such as indexes and kits, package publishes under P-packages and docs merges are
   not deployments, and a repo whose several stacks deploy back to back in one step counts as one
   deployment.
2. **Walk the whole batch on the local stack, on the runtime it deploys on, until it passes**
   (P-local-validate). Anything that makes a local walk row fail (a broken flow, wrong behaviour, a
   defect against what the batch promises) is fixed in that repo's batch, with a delta review, and
   the walk runs again, until it passes, in the WALK-THEN-FIX order of section 5 (every row first,
   then every approved fix moves in together); a note or nit that fails no row goes to the backlog
   (P-ship-first). Only when the walk passes do the deployments start. A runtime move is
   validated on the new runtime locally, never proven by a tier in production.
3. **Then deploy the backends back to back,** each proven live
   (`vivreal-infra:vivreal-deploy-proof`) with an immediate alarm and Sentry read, the next
   starting once the last is proven, **the portal last** (P-api-first). **No staged soak or
   calendar gate between deployments unless the owners ask for one** (release B deploy day: the
   owners waived the tier gate and dropped the 1-hour watch, GO-B-WAIVE-TIER2B and
   GO-B-NO-WAITS). Only a watch window that protects customers stays, and it is a flip after the
   deploy (item 4): a rate limit's week in shadow, a new check's days in shadow or watch-only. The
   hq rule text (P-one-promote) follows in its own PR.
4. **A timed soak that must stay is a flip, not a deployment.** A watch-only or shadow mode, an
   allowlist, a rate limit's mode: ship it in the one deploy behind a parameter or data value, and
   turn it on later with a parameter or data flip. Never a second promote to flip an alarm or a
   mode.
5. **An alarm is created with its actions on when nothing can breach before its soak ends.** No
   follow-up promote flips an alarm's actions. An alarm that could page at its own creation (an
   absence alarm with no datapoint yet) is a design question the plan answers without a second
   deployment, or an owner exception in `decisions.md` (`vivreal-infra:vivreal-observability`).
   **An absence alarm (did-not-run, no data) is created with `TreatMissingData: notBreaching`**, or
   with its actions off and a flip after its first datapoint (release C, L-C-27): CMS's new
   pickup-reminder did-not-run alarm read missing data as breaching over 3 x 3600 s, went to ALARM
   at its creation before the hourly sweep's first run, and paged the owners; its booking sibling
   did the same on 2026-10-30. The plan and its review check every new alarm for a creation-time
   breach, and against the account's own alarm monitors (`references/plan-check.md`, L-E-03).
6. **Check every plan before you run it:** its table of deployments per repo says at most 1 for
   every repo. More than 1 for any repo needs an owner's exception recorded in hq `decisions.md`;
   without it, send the plan back (the reviewer FAILs it too). It also carries the section "Help and
   marketing this release makes untrue or adds" (HELP-MKT-IN-PLAN), or goes back too:
   `references/help-and-marketing.md`. Then, before its GO, the checks in `references/plan-check.md`:
   deploy-role coverage, zero-item proofs, gates on fixtures, and what prep reads (L-D-55, L-D-56,
   L-D-59, L-D-63, L-E-12).

## 2. Slots: the check before every dispatch

The cap and its counting rule are P-cap (the live value `agent-cap`, per machine): count every
running coder, reviewer, researcher, walker, publisher, ledger agent and plan-editing agent, and
any agent whose own background run is still going. A resumed agent takes a slot. A granted extra
slot replaces a freed one, it never stacks. A lowered cap never stops a running agent. Heavy local
runs have their own limit (P-heavy-runs), whatever the agent count.

**The count line, from a fresh agent list read, before every dispatch and every resume** (L-C-07,
L-D-17). Immediately before each Agent call and each SendMessage that restarts a finished agent,
read the agent list (ListAgents, or the background task list) and copy the running names from it:
`running: <n> (<names>) / cap: <the live agent-cap as it stands now>`, plus `/ slot <k>: <purpose>`
for a slot granted for a purpose. Make the call only when n is below the cap; never count from
memory, which dropped a running builder and sent a third agent against a cap of 2 (L-D-17).

**Four rules a dispatch most often breaks** (detail and history: `references/slots.md`):
- **A lowered cap outranks slot-stays-with-piece** (L-D-16): no refill above it, not even a
  finished piece's own review or fix.
- **A conditional cap ends with its condition** (L-D-27): test it against what is running before
  the first dispatch and on every resume; a question offering more slots names the base it adds to.
- **A slot granted for a named purpose takes only that purpose** (L-D-26, WALKERS-ONLY); any other
  dispatch into it is asked first, in the same turn.
- **Zero running is never a resting state** (L-D-35): a turn that ends with no agent running while
  the release path has a ready step is a slip.

**A STOP lends its slot, and the release engineer comes back in the same turn the STOP clears**
(release D, L-D-53). While a STOP waits on a fix, its builder and reviewer use the slots. The
inbox watch (section 3: every `NEED-*` file an agent writes with `vr-need`, and every STOP, NEED,
PROVEN and DONE line `vr-rr` mirrors from a run record; on deploy day the run-record watch as well,
until one release has run on the mirror) and each agent's completion notice are what ping the main
thread; on that ping it writes CLEAR and dispatches a fresh release engineer in
the same turn, with no gap between them. Say this plan to the owners at the STOP (who holds the slot
now, what will ping, and that the release engineer returns in the turn the STOP clears), so a free
slot never reads as a stalled release.

Read `references/slots.md` before the first dispatch of a session: recounting after a stop, the
over-cap stop, a slot staying with its piece (and working on it while it waits, L-D-30), the
five-step slot check (P-release-focus) with the slot held for a walk's fixes, and side work order.

## 3. Dispatch

- **The dispatch template** is `vivreal-workflow/references/dispatch-template.md` (the routing
  hook prints its path): one repo per builder, pinned SHAs, the spec path, the mode, the exact
  commands, full authority and any GO in the FIRST prompt, verified premises, a short report,
  done means pushed (vivreal-skills: committed on a local branch, one PR per batch, pushed only
  when ready to merge, P-skills-push-after-review). Pass the live `model` on every dispatch (P-model).
- **One builder per repo per batch** (P-one-builder, BUILD-D-ONE-GO, L-D-11): one agent type on
  one branch, one PR and one progress file (dispatch template field (1)). A plan's parts are an
  order inside the batch, never a dispatch or a review each. Before the first dispatch, count the
  rows and the reads each needs; a batch over the run budget is briefed up front as planned
  continuation runs with row cards, each a fresh dispatch (L-E-08, `references/dispatch.md`).
  SendMessage resumes the running builder for findings on its own batch and for routed finds. The
  whole planned PR is built, then reviewed once (P-build-then-review).
- **Route each find at once** to the running builder that owns that repo or area, by
  SendMessage ("after your current commit, do X in the same run, then report once"), including
  work that became ready because a dependency landed (P-route-finds). A new agent only when
  nothing owns it and a slot is free. In a release's final stretch, P-ship-first decides instead,
  except for a find in a package whose next version has not published yet, which that version
  fixes (L-D-48).
- **Preparing is not dispatching.** After an environment readiness report, launch the agent that
  uses it in the same turn.
- **Never tell a coder to "consult an expert".** That consumes the coder's own task. Name the
  knowledge skill it should load instead.
- **Every brief also carries** (detail: `references/dispatch.md`): a worktree for every repo it
  touches, never a clone (L-B-45, L-C-01), and the main thread runs nothing in one either (L-C-11);
  the dev docs the change touches, from `docs:impact`, as a map to verify (L-D-13); a progress
  file the agent appends to row by row, summaries last (L-D-02); a hand-back that is a `vr-need`
  file in the inbox (next item) or a GO in the brief, never "message the main thread" (L-D-33); a
  size its context can finish (L-D-34);
  no command that prints a credential (L-D-46); a named demo business checked absent from the live
  data, for a mockup (L-D-08); the owners' UI rules, for a screen (L-B-46); every WSL step changing
  into the worktree first; for a second deploy of a stack, every owner rule that covered its first
  (L-D-61); for a kit stage, the plan's head and hashes per stage (L-D-64).
- **One inbox, one watch** (process tune-up W5; L-E-43, L-D-65, L-E-27). Every agent's hand-back
  is a file that hq's `vr-need` writes into `$VIVREAL_REPOS/_ops/inbox/<release-or-task>/`
  (`NEED-<agent>-<id>.md`, first line `<KIND> <id> <ISO-UTC>`, kind `NEED-OWNER`, `NEED-STACK`,
  `NEED-SYNC`, `NEED-GO` or `NEED-MAIN`), and `vr-rr` mirrors every STOP, NEED, PROVEN and DONE line
  it writes to a run record into the same folder (both `node
  "$VIVREAL_REPOS/_wt/hq-main/packages/fleet-ops/agent-tools/<tool>.js"`). Arm ONE Monitor on that
  folder before the session's first dispatch, never after it: a request written before the watch
  waited 14 minutes (L-D-65). The watch is a 30-second listing of the folder that prints each new
  file's name and first line, matched on the kind anywhere in it, never one spelling of a line (a
  pattern for `] NEED` missed `NEED-` mid-line, and a filter on " main " swallowed a request for 11
  minutes, L-E-43). Every re-arm first lists each `NEED-` file with no `DONE-` file beside it, so a
  request made in a gap is handled, not marked seen. Answer in the turn the watch fires, or say who
  will; the answer is `DONE-<agent>-<id>.md` beside the request, written only after checking what
  it reports (`references/walks.md`).
- **A review brief carries `Decide:` lines and the receipt** (L-E-26). Before each review dispatch,
  copy every open question and every parked, not-built or backlog item from the builder's report
  into the brief as a numbered `Decide:` line, with the builder's receipt path
  (`$VIVREAL_REPOS/_ops/receipts/<repo>/<headSha>.json`). The reviewer answers each (keep, build
  now, or owner), re-testing old parking against the rules in force; before relaying the verdict,
  check every line has an answer, and never tell an owner an agent will decide something its brief
  does not ask. No brief asks a reviewer, or a fix pass, for another full suite or a whole rerun of
  a builder's committed deterministic gate: the one full gate is the builder's, at the end of the
  batch, and the reviewer verifies its receipt (FULL-SUITE-ONCE, L-E-14; SWEEP-NO-RERUN, L-E-15).
- **Pass 3** (P-three-passes as amended; THREE-PASS-FIX-FRESH-REVIEW, L-E-25): a blocker still open
  after the third pass gets the builder's narrow fix for that blocker and a fresh reviewer, with no
  earlier context, on that change only, in the same turn; never an owner question, never
  unreviewed, never a rework cycle. A release-blocking find (P-ship-first's list) still goes to an
  owner.
- **A fix pass is briefed as a closed list** (FIX-PASS-FINISH-RULES, Justin, 2026-12-10): numbered,
  sized to finish in one session, worked in order to the end and reported item by item against the
  list (closed, or why not), never by pair counts. The brief says: rerun only what each fix touched,
  no full re-measure or full suite mid-pass, the full proof once when the list is empty, one
  mechanism per small pushed commit, no new measurement tooling unless an item needs it.
- **A plan goes to review only when complete** (PLAN-DONE-BEFORE-REVIEW, L-D-29): designs drawn,
  reviewed and owner-approved, then folded, then ONE review; a fold brief asks for every passed
  line kept verbatim and a size report per changed section (L-D-44).
- **A renderer publish brief scopes both gates to a sample** (SAMPLE-SITES-CONFIRMED, L-D-32,
  L-D-39): a handful of affected sites plus one control for the render diff, the Studio gate on
  the candidate for the kits that draw a changed part plus one control, never a baseline run and
  never every site; one real-browser probe for a new placement (L-D-47). Steps:
  `vivreal-workflow:package-publisher`.
- **Content adds go through the product's own screens** (P-content-through-ui), by an agent acting
  as an owner (for a help or vivreal.io page, `vivreal-content:help-page-producer`), and a
  producer's PUBLISH APPLY or ADD is a fresh dispatch quoting the GO and the plan's sha256 (L-B-39);
  its PLAN needs no GO (L-D-09). Detail: `references/dispatch.md`.

## 4. Owners

- **An owner is Justin or Hunter**; either may give any GO (P-owners). **Collecting a GO or an
  owner decision** (P-go-form, amended by the owners' GO-IDENTITY, release C lesson L-C-22): read
  the owner from the GitHub account this session's `gh` is signed in as, `gh api user --jq .login`,
  and map it by P-go-form, the one place the login map lives (hq `docs/standards/process.md`, read
  with `git -C "$VIVREAL_REPOS/_wt/hq-main" show origin/main:docs/standards/process.md`). Only when it
  prints a login the map does not name, or nothing (`gh` signed out, the call failed), ask "Who is
  giving this go, Justin or Hunter?" in the same question. Never infer the owner from the Claude
  account, an account email or git config: release C's session ran on a shared support login for
  part of a day. ALLOW: a GO typed in a session whose login the map names is recorded as that owner
  with no question. REFUSE: a login the map does not name is never mapped to an owner, however
  close it looks; ask. Run
  `date -u +%Y-%m-%dT%H:%M:%SZ` right after the answer, and quote
  `GO: "<exact words>" from <Justin|Hunter>, <ISO time>, <source>` in the FIRST prompt of the
  dispatch. For a portal release, ask for the walk sign-off on the exact head in the same question.
- **A blocking question stalls everything behind it, so at night only release-path questions go
  in a dialog** (release B main thread, 2026-11-18). A dialog the owner has not answered holds every
  other action of the session, including the free slots' work. When an owner may be away, ask in a
  dialog only for what the release path needs next (a GO, a STOP decision); put every other question
  (backlog placement, next-release scope) in the session's report or the release state, and
  keep the slots working while it waits.
- **At "stepping away", ask everything at once, then decide** (release D, L-D-05; its P- rule
  text comes by its own reviewed hq PR). When an owner says they are stepping away, put every
  foreseeable question in ONE dialog now, with standing delegations offered (take the recommended
  option, reviewed mockups approved, small GOs), then never block on a single question again:
  decide by the recommendation and record each call in the release state with its time. Two single
  questions in a row after "stepping away" had the owner answer each by hand.
- **Words need no owner sitting** (owners, Justin 2026-11-21T00:51:53Z, L-C-02; its hq
  `docs/standards/process.md` row comes by its own reviewed hq PR). Owner-facing words (screens, emails, help pages, a design's lines) are
  approved by a voice pass against hq `brand/voice.md` (`vivreal-product:marketing-auditor`) plus
  the reviewer's pass of the design or batch that carries them. There is no word sitting step and
  no words question to the owners: where a line offers two choices, the recommended one stands.
  A line added or changed after its voice pass (a mockup answer, a builder's draft) gets its own
  voice pass before the walk, and the main thread records each line in the release's word file.
  Owners still decide features, behaviour, looks and mockups (PROC-4).
- **One GO runs the whole remaining runbook** (P-blanket-go): dispatch the release engineer once
  in RUNBOOK mode with every remaining step and that GO quoted once; no per-step check-ins.
- **A GO covers the door it names.** A GO recorded for one way of making a change (in Studio,
  through help-publish, by a deploy) does not cover another (a one-off script, a different route):
  ask the owners for that door, and for a one-shot have them approve its exact dry-run pin line
  (`vivreal-workflow:ops-one-shot`, "Who runs it"). A release B search change approved as a Studio
  change was planned as a one-shot under the same GO, and its review stopped it (F541 B3).
- **An owner-gated command** (a deploy-role change set, a typed confirmation) wants the owner's
  approval, not their typing: re-check its shape, then run it yourself (P-owner-gated-yourself).
- **Before asking an owner anything, grep hq `decisions.md` and the plan's open-question table for
  the subject's names** (release E, L-E-11), and name the records searched in the dialog's draft: a
  question HOSTING-WOG-DOMAIN-MOVE had settled was asked again, answered twice, and the second answer
  withdrew the first.
- **A one-line confirmation of a multi-step ask covers only what its words say** (release D,
  L-D-60): record those steps, or ask which were done. "Yep just did its all good" was recorded as
  two sign-ins when the owner had done one, and a lane reads the run record as fact.
- **Numbers relayed to an owner add up first** (release E, L-E-16): check a builder's counts sum to
  the total it reports before relaying them; a sweep's 1,103 reads went out as 210 + 28 + 87.
- **A fact in approved words changes only from its source record** (release E, L-E-07): before
  editing a number or a date in owner-facing words, follow the citation to the record that measured
  it, never a later document that cites it; a peak "corrected" from a citing document cost a review
  pass.
- Warn the owners before any Sentry test event or a probe that can trip a paging alarm
  (P-sentry-warn); before dispatching any production run, read its runbook for alarm and paging
  effects, warn first, and say in the brief that the warning was given (release E, L-E-10: a run
  briefed "no probe that pages" found a throwaway app counted toward a paging alarm and stopped
  before its first write, unwarned). Report unusual CI, build or agent spend the first time it shows (P-flag-cost).
  In a live support chat, type the reply and never press send (P-chat-drafts). No added WAF spend
  (P-no-waf-cost). No new QA users or businesses (P-no-new-qa-users).

## 5. Walks

- **A reviewed walk plan first** (P-walk-plan): every change in the release maps to a row with
  preconditions, steps, the expected result, a REFUSE check and the view, and every blocker is
  cleared before the walk GO. **Every local walk runs Chromium, WebKit (Safari) and Firefox, on any
  machine, and every row that tests click, focus, touch or keyboard behaviour has a leg in each**
  (WEBKIT-WALK-LEGS, L-D-38; WALK-THREE-BROWSERS): a Chromium-only walk passed a pick that every
  Safari user lost, so a walk plan without those legs is not ready for review. The walker opens
  every leg through hq's walk harness (`openView` with `{ browser }`, never a bare browser), closes
  views only through it, and checks the three browsers with the onboarding doctor before the first
  row (`vivreal-product:qa-walker`, "Chromium, WebKit and Firefox"). Every row also carries a
  `files:` column of repo-qualified paths (`<repo>:<path>`, P-walk-plan as amended), which is how
  a fix picks the rows it re-walks (item 5 below).
- **Rows are read against the walked head before review** (release E, L-E-35; the row checks are
  `vivreal-product:qa-walker`, "Rows against the walked head"): a plan or manifest whose rows name
  controls, editors, layouts or data the walked head does not have makes false FAILs a pre-hunt
  then has to unpick.
- **Dry-start the stack before asking for the walk GO** (release D, L-D-18), a named walk
  precondition, by script since the process tune-up (W1): `node walk-preflight.js --dry-start
  --config <config>` (hq `packages/fleet-ops/e2e-local/`) starts the full stack on the walk heads
  exactly as the walk will run it (production builds, every site and every flag), needs `probe` 0
  and every service up, stops it, and writes `<walk>/ready.json` (heads, flags, times, the walk
  config's sha256). At the GO, `node walk-preflight.js --ready-check --config <config>` prints the
  sha256 the GO dialog quotes; it refuses, with no hash, when the config or a head changed after the
  dry start, when there is no ready file, or when a restart is pending, so dry-start again rather
  than quote anything else. Release D proved its harness on a smoke run only, and the walk stopped three
  times before its first row (about four hours). The preflight and the keep-awake start refuse on a
  pending Windows restart (W4): finish the updates and restart first, never mid-walk (a reboot cost
  release E about four hours). Walk the exact flows before any recording (P-walk-before-footage).
  A row that needs a Sentry event (the local portal sends none) or a Stripe event in key mode
  (`stripe listen --forward-connect-to` forwards only connected accounts' events) is planned not
  walkable (NW) with its named proof, or given a harness path, before the walk GO (release C,
  H-P12-1 and H-P5-3).
- **One walker run, every row first, then fix** (P-local-validate, its WALK-THEN-FIX clauses;
  release C lessons L-C-21 and L-C-06). Moving each fix into the walk as it was approved cost a
  stack restart per fix (eight on 2026-11-23), walkers paused or cut off at each, coordinator races
  and rows walked on a moving target. So:
  1. **One `vivreal-product:qa-walker` run walks every lane in plan order**, never one dispatch per
     lane. It pauses only at a setup point (a stack restart the plan names, a tier flip, an owner
     action), by a `vr-need` file in the walk's inbox folder (section 3, "One inbox, one watch"),
     and goes on when the main thread writes its `DONE-` file. The stack handshake lines
     `walk/coordinator.js` acts on (`NEED-STACK-STOP`, `PAUSED-<walker>`, `STACK-UP`) stay in the
     defects file, where the coordinator reads them.
  2. **It walks every row on the stack as it stands.** Each defect is filed live and the walk goes
     on. No head moves and no stack restart to re-walk a fix mid-walk; a restart only at a setup
     point or for a harness failure.
  3. **Fixes are routed, built and reviewed in parallel while it walks** (P-route-finds, the held
     fix slot of section 2 item 5). What waits is moving them in: never re-walk a section before
     moving on.
  4. **After the last row** (the walker's `## WALK PASS 1 COMPLETE` line), every approved fix moves
     into the stack together, in one restart, then one walk over every failed row and the rows each
     fix's rerun list names (`vivreal-workflow:vivreal-writing-plans`, "The walk plan and its fix
     loop"), repeated until every row passes. The fix plan folds what has landed while the walk
     runs (L-D-30), and goes to review only once every design and mockup it needs is approved and
     folded (L-D-29).
  5. **Each re-walk round is a generated phase** (P-local-validate as amended; O-8, W2): hq's
     `e2e-local/tools/vr-walk-phase.js --plan <walk plan> --walk <walk folder>` reads each repo's
     walked head from `ready.json`, the PR heads from `gh pr view`, the diff between them and the
     failed rows from the defects files, and writes the round's phase file (the failed rows, every
     row whose `files:` meets the diff, and the plan's end smoke lane, one row per lane), its walker
     brief and the NW list verbatim, every input's sha in the header. Never hand it a fix or
     failed-row list; it refuses one. A generated phase and brief need no review of their own (their
     inputs were reviewed and the tool is), so the walker goes in the turn the tool exits 0. A stop
     for an "uncovered file" (a fix touching a file no row lists) means a new row in the walk plan,
     a plan delta reviewed by changed section, before the round runs.
- **A walk brief copies the plan's NW list for its lanes, word for word** (release C, the part 10
  brief named two rows the plan makes not walkable locally). Never retype or summarise it.
- **A pre-hunt before each stretch, and a defect-class pass in the batch review** (release E,
  L-E-36; W3). While one stretch walks, a read-only `vivreal-principal:researcher` reads the next
  stretch's rows against the walked head with `references/defect-classes.md` and the defect
  families the walk has found so far; its real finds join the open fix PR and its row-text finds
  the manifest, before any walker presses anything. R5b's pre-hunt found 4 defects, 6 row-text
  false FAILs and a data gap that way. Every review brief for a batch that will be walked names
  `references/defect-classes.md` for the reviewer's defect-class pass over the diff.
- **The stack starts detached** (release C, H-P10-1: a usage limit cut the walker's background
  shells, and the stack's API children died with them). Whoever starts it starts it as a detached
  process that outlives the starting shell (a Node `spawn` with `detached: true` and `unref()`, or
  `setsid -f` in WSL), with its pid file in the current walk part's folder, so a later session can
  find and stop it.
- **A row names the account state its expected result rests on** (which payments provider is
  active, the plan, a connection, a sandbox item), and the walk reads that state before the row
  runs. A release B row expected one QA business to sell through Square in the same session that
  used its Stripe, which one provider at a time makes impossible (walk coverage review B1).
- **A brief quotes a control or dialog label only as the screen prints it** (release B, L-B-30),
  read at the walk's head from the screen or its code, never from memory or another dialog: a brief
  asked the walker to press "Close and lose them" on a dialog whose button reads "Leave without
  saving".
- **The walker reads Sentry for its own window; the main thread resolves** (W6, replacing L-B-30's
  relay). `vivreal-product:qa-walker` holds the read-only Sentry search tools: its report lists the
  issues first seen in the walk's window per project the walk touched, each tied to its row. It
  resolves, assigns and mutes nothing; the main thread resolves each test-caused issue with its
  reason (P-sentry-clean). A report whose Sentry read failed says so in its first lines; read those
  projects yourself before the walk closes.
- **A copy row that names a control is checked on the screen where the copy shows** (release B,
  L-B-15). Its expected result names the control as THAT screen labels it, and where it sits, read
  at the walk's head, never from the form where the control is first named: release B's sales-tax
  line said "Choose Connect with Stripe above" on a board whose only Stripe sign-in control reads
  "Switch to signing in with Stripe", below it, and the plan's STOP check had compared the words
  with the connect form. A row whose evidence is a test names the deployed handler its mock was
  built from (`vivreal-workflow:shared-standards`, Testing rules): a mock in the wrong shape is how
  "Create my site" read as tested while it failed.
- **From the walk's start to its end marker, the next slot that frees is held for its fixes,**
  never given to side work (section 2, item 5); the walk itself never waits for it.
- **Watch the defects file, keep the machine awake, and clean up after the walk**: the steps are
  `references/walks.md` (the harness in hq `packages/fleet-ops/e2e-local/walk/`, the defects watch
  and its re-arm, one message at a time to a running walker (L-D-28), done files, helpers and watch
  pipes, the keep-awake, the restart handshake). Read it before arming the first watch.
- **Keep the walk's known errors off the Sentry quota:** add the project's IP inbound filter for
  the walk machine before the walk, and remove it after.
- **Warn the owners before a walk's refusal and membership rows, and read Sentry right after**
  (release B, L-B-18). The IP filter stops only the walk browser's own events; a refusal by design
  (a removed member's open session, a view-only member on an owner screen) or a real bug is logged
  by the backend, files a NEW issue and pages the owners (P-sentry-warn): three Secure issues came
  from one day's walks unannounced. Before the walk GO, name those rows to the owners; after the
  walk's end marker, check the walker's issue list against its refusal rows and resolve the
  test-caused issues with that reason (P-sentry-clean).
- **A walk on the live app, read only or not, warns the owners first and names its alarms**
  (release D, L-D-66; P-sentry-warn). A read-only walker opening Studio's section picker on QA
  scratch-2 sent three 500s to Secure and paged the owners twice (`VR-Secure-API-CreateSites-failed`,
  `VR-Secure-API-api-5xx`): a read-only brief is not a no-page brief. Before a live walk, list the
  alarms with actions on every backend the walk's screens call (thresholds go as low as 3 in an
  hour), warn in chat, and brief the walker to stop and report on the first 5xx it sees.
- **A failure that may be a timeout or a 5xx is reproduced in production once, after warning the
  owners** (release D, L-D-62; P-sentry-warn), and its cause is read from metrics and logs, never by
  loading it again: three loads of one admin page ran a Secure function to its 30-second timeout
  each time and fired two alarms that paged the owners.

## 5a. Deploy day

Read `references/deploy-day.md` before the first lane starts (release C, L-C-25 to L-C-33): watch the
run record by its line count, one heavy WSL build at a time across lanes, keep the machine awake from
the first deploy to the last lane's end, no shared lock held across another lane's wait, bounded lane
dispatches with `HANDOFF` lines, ghost runs listed and watched, an alarm paused only between two
verifier runs, and no site deleted while its deploy runs.

**The run-record watch stays beside the inbox watch** (W5; L-D-65). Until one release has run on
`vr-rr`'s mirror into the inbox (section 3), deploy day keeps the run-record line-count watch as
well, armed before the first release-engineer dispatch and counting from the record's line count
at that dispatch, never after it (L-D-65, as section 3 says for the inbox).

**W0: every tool a deploy workflow downloads is pinned** (release D, L-D-52). Before D1, grep each
deploy workflow the run will use, on its deploy line, for an unpinned download (`get-cli`,
`install.sh`, `@latest`, a `curl` piped to a shell, an action at a branch), with the command in
`vivreal-infra:vivreal-deploy-proof`, "Before the deploy: every tool the workflow downloads is
pinned". One hit is a STOP before D1, fixed forward through a reviewed PR. A pin added after a
release is backported to every line that release could roll back to before that line can roll back,
because a rollback runs the rolled-back tree's own workflow.

**Window open: every P row has its DONE line, read from the runbook's own list** (release D,
L-D-54). Before the first window dispatch, re-read the runbook's order line and list each P row
with its DONE evidence (a progress line or a run-record line), never from memory. Release D's
window opened with P5 (three PR base moves and a package merge) never run, because the progress
entry was read in place of the runbook's list; a review caught it before a deploy needed it.

## 6. Records

- **Every time in a record comes from `date -u` in the same command** (release D, L-D-01, then
  L-D-07 three more times: a habit note did not hold). A record script takes its time as an
  argument filled by `$(date -u +%Y-%m-%dT%H:%M:%SZ)` in the same command line; a sheet cell that
  carries a time is written only after a `date -u` call in the same turn. Never type an "as of" time
  from memory.
- **Release state** (P-release-state): `progress.md` on the branch the live value `release-state`
  names, with a `## Lessons` list. Pull before you write it and push right after; both owners'
  sessions write it. Keep a checkpoint current so a lost session costs a status check, not work.
- **The sheet** (P-sheet): one owner runs a release, the live value `release` names who; the
  Assigned to column claims everything else, and a name goes in BEFORE work on a row starts.
  Only a main thread writes the sheet, never a subagent. Re-read the cells before every write.
  Update it with every batch state change, in the same pass as `progress.md`. Recipes, columns
  and vocabularies: `references/sheet.md`. For a large refresh, dispatch
  `vivreal-workflow:ledger-keeper` in its SHEET-PREP mode (release C, L-C-16): it reads the sheet
  and the records and returns an edit list, which the main thread re-reads against the cells and
  applies itself.
- **An agent's STOP is recorded the same hour.** When a release-path agent reports STOP (a kit
  stager's `STOPPED at step <k>`, a release engineer's STOP line), write it into the release's
  `progress.md` with its reason within the hour, before deciding the next step (release C,
  `design-fl10-placement.md` section 5).
- **Backlog rows lag the release plan.** Before triaging the backlog or dispatching a fix from it,
  search the latest release plans for the item id; a row is not ticked when a release ships it.

## 7. Resume

- Sweep for orphans first (`vivreal-workflow:fleet-concurrency`).
- **A worktree a cut-off agent used is swept before anyone touches it** (release C, L-C-05). A
  usage limit left one agent's shell running for hours, blocked on input in front of a scripted
  file edit, in a worktree another agent then reviewed and approved. Before you resume that agent,
  or dispatch a review or a merge of that worktree, list the processes whose command line names the
  worktree (fleet-concurrency, "Sweep for orphans"), stop them, and check the worktree is clean at
  its expected head (`git -C <worktree> status --porcelain` prints nothing and
  `git -C <worktree> rev-parse HEAD` is the head the agent reported).
- **A "stalled" notice describes the output stream, not the process.** Before relaunching, check
  the agent list and the agent's working directory for new writes; a relaunch beside a live
  agent in the same directory races it toward the same irreversible step.
- **Before the first dispatch after a resume, test every conditional cap against what is
  running** (L-D-27, section 2); a cap whose condition has ended is the base cap.
- **A resume message restates the whole remaining list** (release D, L-D-12). A portal builder
  resumed after a usage limit opened its PR with about a third of the batch unbuilt and reported
  done. The message names every unbuilt row from the builder's progress file and says the PR opens
  only when every row is built, bar a row blocked by a named outside input.
- **Resume a rate-limited agent with SendMessage**, never a duplicate dispatch, and count it first:
  a resumed agent takes a slot (section 2). An agent cut off
  by a usage limit while the live `model` changed is re-dispatched fresh on the current model from
  its progress file (P-model).
- **"Completed" with no final report is a stall, not done** (release B, L-B-43). A coder whose two
  full-suite runs hung sat "waiting on background work" while the agent list showed it completed.
  Treat any agent the list shows completed without its final report as stalled: check its runs
  (the processes it started, its newest writes and logs), stop a hung run, and resume it with
  SendMessage to finish and report (it takes a slot, section 2). Its piece is not done until the
  report is in.
- **A resumed or running release engineer only narrows.** After a STOP, resume it with SendMessage
  only for read-only follow-ups (a proof, a record, a read the STOP asks for). Any new production
  write after a STOP (a merge, a fix-forward PR, a deploy, a promote) is a FRESH dispatch whose first
  prompt quotes every GO it relies on verbatim (P-go-form), including the GOs of the first
  dispatch; a release engineer declines a write asked for in a resume message, rightly.
- **A cleared STOP and the fresh release-engineer dispatch are one turn** (release D, L-D-53). When
  the ping arrives (the inbox watch, the deploy-day run-record watch or a completion notice), the
  main thread writes CLEAR and makes the fresh dispatch, quoting every GO, in that same turn;
  section 2 has the slot plan the owners hear at the STOP. **A CLEAR is written only by the tool**
  (release D, L-D-68): `vr-rr clear --record <path> --id <id> --stop-line <n> --note <decision>`
  (`rr_clear` on a record kept by an older `rr.sh`), never a CLEAR line by hand, because the open-STOP
  read matches a CLEAR to its STOP only by its stop-line field; then `vr-rr open-stops` must no
  longer list that line. Two owner-cleared STOPs written by hand stayed open and stopped the next
  release engineer at step 0.
- **An interrupted or rejected outward command may already have run** (release E, L-E-30). After
  a merge, push, deploy or write is interrupted or rejected, read its effect back first (the PR
  state, the ref, the resource) and tell the owner what happened, before anything else.
- **The same holds while it runs** (release B, L-B-24). A GO that widens a RUNNING release
  engineer's timing, scope or proof (a waived gate, a dropped watch) is never sent by message: it
  declines it and stops. Ask it to stop at a safe point (or let it reach one), then make a fresh
  RUNBOOK dispatch quoting every GO. On release B's deploy day two widening GOs sent mid-run were
  declined and cost about 20 minutes before any write.
- **Narrowing by message works, and so do hold files** (L-B-35). "Stop after FIN-D7" sent by
  SendMessage was accepted. A main-thread step between two runbook steps (a one-shot, a data fix)
  is a hold: the dispatch names a marker file the engineer waits on before the next step, and the
  main thread writes the done marker when its own step has ended and been checked.

## 8. Close-out

- Ship first (P-ship-first): once shipping, an unapproved repo gets exactly its reviewer's
  blockers fixed; an approved repo is not reopened for notes; new non-blocking finds go to the
  backlog with their evidence.
- The post-release list (`post-release-list.json`) has three groups that keep what the release
  changed true, beside the release's own rows:
  - **Docs** (`DOC:` rows, P-post-release-docs): every dev doc the release made untrue, by
    `vivreal-workflow:system-doc-writer`. Dispatch it after the last deploy and the last hq merge,
    with a time budget in the brief. It regenerates the generated tables (fleet-ops
    `inventory:connections` and `inventory:dependencies`) ONCE, as its last step; never ask for a
    re-run mid-pass, and never forward another agent's regenerated tables as a trigger (they are a
    cross-check). Release C's pass ran three regenerations of over 20 minutes each and took close to
    three hours (L-C-38). The connections table tool now reads AWS with a 60 s deadline per read, six
    at a time, and a timed-out read voids the run by name (release D, F697); never merge a change
    to it while a regeneration runs (L-C-40).
  - **Skills** (`SK:` rows, P-post-release-skills): re-sync the skills and tighten agents from the
    release's slips; skills changes are reviewed on a local branch and pushed as one PR only when
    ready to merge (P-skills-push-after-review).
  - **Help and marketing** (`HELP:` rows, one per page of either kind, P-post-release-help as
    amended by HELP-MKT-IN-PLAN): only the publish, after the deploy; the drafting, publish and
    same-day defects triage steps are `references/help-and-marketing.md`.
- Drain the `## Lessons` list (section 9): the release is not closed while a row is `owed`.
- Each owner runs `node "$VIVREAL_REPOS/_wt/hq-main/packages/fleet-ops/agent-usage/memory-audit.js" --count`
  on their own machine; the target is `memory-only=0 broken=0`.

## 9. Where a lesson goes (in the session it is learned)

1. **Classify it:** an owner rule (P), a repo trap or fact (T), an agent behaviour (A), a
   main-thread playbook step (O), a run note, session state (S) or something personal (U).
2. **Send it home now,** by a reviewed PR (for vivreal-skills, the current batch's PR): an owner rule to hq `docs/standards/process.md` and
   `INDEX.md`, ALWAYS by a reviewed hq PR, never pushed to hq `main` the way a live value is
   (release D, L-D-37: a rule and a budget raise went straight to `main` by copying an older
   direct rules commit; only a one-line live value goes direct, section 10); a trap to its vivreal-skills knowledge skill, `shared-standards` or the anti-pattern
   catalog; agent behaviour to that agent's definition; a playbook step to this skill (skills
   changes go on the current batch's local branch, take a definition review, and ship in that batch's
   one PR, pushed only when ready to merge, P-skills-push-after-review). A run note goes to hq
   `docs/agent-notes/<agent>.md` with the next records write.
3. **When a PR cannot run now** (ship first, a full cap, a release step waiting), append a row to
   the current release's `## Lessons` list in `docs/projects/next-release-<X>/progress.md`:
   `| L-<release>-<nn> | <P/T/A/O/run note> | <one line> | <home file> | <owed / PR #n / merged <sha7> / dropped: why> | <ISO time> |`
4. **The post-release passes drain it:** P rows and run notes into the Docs group (`DOC:` rows),
   T, A and O rows into the Skills group (`SK:` rows) of `post-release-list.json`.
5. **Private memory keeps a pointer, never the only copy.** When Claude Code saves a memory note,
   give it a `shared:` field in its frontmatter: `hq:<path>#<P-id>`, `skills:<path>`, `hq:<path>`,
   `lessons:<release>/<L-id>`, `none (personal)` or `none (session)`. No shared file ever cites a
   memory note (the hq standards lint and this repo's check-definitions refuse it).
6. **Agnostic by construction** (P-agnostic): `${VIVREAL_REPOS}` in every path; no machine path,
   user name, private email address or account id in a shared file.

## 10. Flipping a live value

**The owner's words take effect in this session at once; the commit carries them to every other
session.** Only a key in `live-values.md`, and only on an owner's words taken per P-go-form. It is
the one exception to P-review-every-change: a direct one-line commit to hq `main`. Nothing else
goes direct, a rule or a lint budget included (L-D-37). Run it in a kept
hq worktree at `origin/main`, never an owner's checkout. Nothing to install: the lint and its tests
have no dependencies.

```bash
export MSYS_NO_PATHCONV=1
W="$VIVREAL_REPOS/_wt/hq-live-values"
test -e "$W/.git" || git -C "$VIVREAL_REPOS/_wt/hq-main" worktree add --detach "$W" origin/main
# One chain: a dirty worktree stops it here, before the checkout can carry the edit along.
test -z "$(git -C "$W" status --porcelain)" && cd "$W" && GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never timeout 300 git fetch origin && git checkout --detach origin/main
# Edit the ONE line of that key inside the live-values markers, keeping `- <key>: <value> | <source>`.
npm run standards:lint
node --test "packages/fleet-ops/standards-lint/test/**/*.test.js"
git diff --numstat origin/main
```

**The worktree starts clean.** The `status --porcelain` chain exits non-zero when `$W` holds any
change, and also when its `git fetch` or its `git checkout` fails. Tell which by running
`git -C "$W" status --porcelain` on its own:
- **It prints anything:** the worktree is dirty (another session's flip in flight, or a STOP that
  was never restored). STOP there, leave the file alone (P-shared-checkout), and tell the owner what
  it printed.
- **It prints nothing:** the fetch or the checkout failed. Read that command's own error (no
  network, or a lock another git process holds, which you wait out and never delete), then run the
  chain again; never edit until it exits 0.

The last command must print exactly one line, `1<TAB>1<TAB>docs/standards/live-values.md`.
**STOP on a non-zero exit or any other diff output, and do not commit:** tell the owner which check
failed. This session keeps the new value meanwhile. Then restore the file you edited,
`git -C "$W" checkout -- docs/standards/live-values.md`, and confirm `git -C "$W" status --porcelain`
prints nothing, so the kept worktree does not block the next flip; only the session that made the
edit restores it (P-shared-checkout). Otherwise commit with the subject
`live-values: <key> <new value>` and the body `Owner: "<exact words>", <Justin|Hunter>, <ISO time>`,
push with `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never timeout 590 git push origin HEAD:main`, and prove it:
`GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never timeout 60 git ls-remote origin refs/heads/main` equals
`git rev-parse HEAD`. A rejected push: fetch, check out `origin/main` again, re-apply the line,
re-run the three checks, never force. The standards-lint workflow then runs on the push; a red run
is reverted by the same recipe. No `npm test` and no `npm ci`: a one-line edit inside the live
block can change only what the lint checks (P-one-suite), and the three checks take seconds, so
they hold no heavy-run slot.
