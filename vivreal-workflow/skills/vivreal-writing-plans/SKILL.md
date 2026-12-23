---
name: vivreal-writing-plans
description: 'Use when you have an approved Vivreal spec or requirements for a multi-step task, before touching code. Vivreal-owned fork of the writing-plans discipline; saves the plan to docs/projects/<slug>/plan.md, hands execution to the coder / the /implement command, and AUTO-DISPATCHES the reviewer on the finished plan. Triggers on: write the plan, implementation plan, plan this feature, break down the work, plan the migration.'
---

# Vivreal Writing Plans

Vivreal-owned planning discipline. Produces a bite-sized implementation plan and
then AUTO-REVIEWS it with the reviewer agent. No dependency on superpowers.

**Announce at start:** "Using vivreal-writing-plans to create the implementation plan."

**Save plans to:** `docs/projects/<slug>/plan.md` (feature/audit/refactor) or
`docs/projects/<slug>/design.md` (architecture-only). NOT `docs/superpowers/`.

## Scope check

If the spec spans multiple independent subsystems, split into one plan per
subsystem. Each plan must produce working, testable software on its own.

Research a build depends on (inventories, censuses, field audits) finishes before that build
starts; a plan never schedules the two in parallel (owner rule P-research-first, vivreal-hq
`docs/standards/process.md`).

Every plan revision re-reads each target repo at its deploy line itself and records the tip SHA
it verified against. Shipping to a repo while its plan is being revised makes the plan wrong by
your own hand.

## File structure

Before defining tasks, map which files are created/modified and what each is
responsible for. Design units with clear boundaries; prefer small focused files;
in existing repos follow established patterns.

**Map the blast radius from the dev docs too** (release D, L-D-13). Run
`npm run docs:impact -- <repo>:<path>` (and `docs:route` for a symptom) in the kept hq worktree
for each changed path, and give the plan a blast-radius section listing the documents, use cases
and pinning tests it returns, each verified at the deploy line, never taken as proof; a document
found untrue becomes a DOC row. Release D found its blast radius late from code reads alone
(four layouts behind one fix, a counter with writers in three repos).

## Cross-repo plans: shared values and package consumers (REQUIRED)

A plan that touches more than one repo carries both of these, so no builder waits on another:

- **Shared values table (owner 2026-11-10).** Every word, constant, field shape and API contract
  two repos share, with its FINAL value, in one table each repo's builder pins. Parity tests
  compare against the planned value and tolerate a sibling only at its exact old value (skip by
  name, fail on anything else). Sequence one repo after another only on a real runtime
  dependency (a published package, a deployed API), never because a test reads the other
  checkout: the open-backlog plan held EventHandler behind the portal for words already approved.
- **Every read one repo serves another is a contract row** (release D, L-D-15). The sweep lists
  each screen field a design names, in prose or in its route and screen tables, with the route
  that serves it (repo, method, path, the field in the response). A field with no route is an
  unpinned contract, planned before review: release D pinned its shared values but missed three
  admin reads named only in a design's tables, and the backend passed review twice without them.
- **Words approved without an owner sitting (owners, Justin 2026-11-21T00:51:53Z, L-C-02).** A plan
  never schedules an owner word sitting and never holds a build on the owners' choice of words. Each owner-facing line in
  the shared values table names its approval: a voice pass against hq `brand/voice.md`
  (`vivreal-product:marketing-auditor`) plus the reviewer's pass of the design or batch that
  carries it, and the plan lists that voice pass as a step with the lines it covers. Where a line
  offers two choices, the recommended one is the plan's value. Owners still decide features,
  behaviour, looks and mockups.
- **Package consumer list (owner 2026-11-11).** A plan that publishes a shared
  `@hillbombcreations/*` package lists EVERY consumer from a fleet pin sweep made while writing
  the plan, with the version each moves to and the PR that moves it. Naming only Templates and
  the portal for the renderer left Secure and Client API on 1.97.0 until the walk readiness check.

## Deployments per repo (REQUIRED in every release plan)

The owners' rule (hq `docs/standards/process.md`, P-one-promote, amended 2026-11-18): "it should be
one deployment per repo per release, we validate everything locally and once validate then we
deploy" and "we'll validate locally and if we find defects we fix them and rerun locally until it
passes the valdiation then one deployment per repo". A release plan carries this table, and every
row's count is at most 1:

| Repo | What its one batch carries (features, fixes, runtime move, alarm actions, help or site move, IAM conditions) | Deployments in this release | Flips after the deploy (parameter or data only) |
|---|---|---|---|

- **Everything a repo needs rides its one batch.** The whole batch is walked on the local stack, on
  the runtime it deploys on (P-local-validate); anything that makes a local walk row fail (a broken
  flow, wrong behaviour, a defect against what the batch promises) is fixed in that repo's batch,
  with a delta review, and the walk runs again, until it passes; a note or nit that fails no row
  goes to the backlog (P-ship-first). Only then do the backends deploy back to back, each proven live
  with an immediate alarm and Sentry read, the next starting once the last is proven, the portal
  last (P-api-first). No staged soak or calendar gate between deployments unless the owners ask
  for one (the owners dropped the 1-hour watch on release B's deploy day, GO-B-NO-WAITS; hq
  P-one-promote); a watch window that protects customers stays as a flip after the deploy.
- **What is not a deployment.** Parameter and data flips, one-shots such as indexes and kits,
  package publishes under P-packages and docs merges are not deployments, and a repo whose several
  stacks deploy back to back in one step counts as one deployment.
- **A timed soak is a flip, not a step that deploys.** A watch-only or shadow mode, an allowlist, a
  rate limit's mode ships in the one deploy behind a parameter or data value; the plan's later step
  is the flip, with its GO and its undo.
- **An alarm is created with its actions on** when nothing can breach before its soak ends; an alarm
  that could page at its own creation is shaped so it cannot, inside the one deployment. An absence
  alarm (did-not-run, no data) gets `TreatMissingData: notBreaching`, or actions off with a flip after
  its first datapoint: release C's new CMS did-not-run alarm breached at creation and paged the owners
  (L-C-27). The plan lists every new alarm with its missing-data setting.
- **One builder and one review per repo** (BUILD-D-ONE-GO, release D, L-D-11; P-one-builder,
  P-build-then-review). The plan names one builder for each repo's whole list and one review of
  the whole batch. Parts (P-1, P-2) are an order inside that one run, never a dispatch or a review
  each; a part waiting on an outside input is finished by the same builder by resume. Release D
  split the portal into twelve parts with "a delta review per part", and three plan reviews passed it.
- **One row per repo.** Every stack, app and dated step of a repo is in its one row. Splitting a
  repo across rows (an app or a stack in a row of its own, so each reads 1 or 0) hides a count of 2:
  a release B final plan did that for one repo and its review failed it (NEW CLASS).
- **A count above 1 needs an owner exception recorded in hq `decisions.md`**, cited in that row;
  without it the plan review FAILs (trap 10 below). Only release B's deployments already made before
  the owners' decision (hq `decisions.md`, 2026-11-18T16:48:03Z) are exempt.

## Runbook commands and STOP conditions (REQUIRED in a release plan)

- **Every command carries every argument its script needs**, checked against the script's own
  argument parser, cited by file and line beside the command. Name every value (an item id, a
  journal, a run folder) or the step that produces it; a builder or release engineer must never
  supply one from memory. A release B walk row left out the item id its script's parser requires.
- **A STOP on "a new alarm" lists the known baseline alarms with their history**, so a quiet-week
  alarm (one that breaches on most quiet days) is classified against its own record instead of
  halting a correct step, and any alarm on a resource the step changes stays a STOP.
- **A merge that deploys a whole-repository package names its size check.** A function that packages
  the repository root (`CodeUri: ../`) can exceed the Lambda unzipped-size cap once coverage output or
  dev dependencies ride along; the step names the workflow's prune and size check, and the last
  deploy's size, or adds them first.
- **An enable-then-dispatch step waits for the enable** (release C, L-C-26): enable, read the state
  back as `active`, wait about 60 s, dispatch, confirm a job started within minutes; a run queued
  with no job gets exactly one re-dispatch in that same order, and a second ghost is a STOP. Two
  promotes dispatched a second after the enable ghosted (queued forever, 0 jobs).
- **Each row names the shared lock it takes, held for that row only** (L-C-29). A lane that held a QA
  business's lock across a wait on the other lane's proof made a lock cycle between the lanes.
- **A check that compares before and after names its before-capture as its own row ahead of the
  deploy**, owned by a lane (L-C-35); without it the check can only be VOID.
- **Lanes are dispatched with bounded row lists**, the deploys or the checks after them, never both,
  each row ending in a `HANDOFF` line (L-C-33); and the deploy day holds the machine's keep-awake
  from the first deploy to the last lane's end (L-C-28; `vivreal-workflow:release-conductor`,
  `references/deploy-day.md`).
- **Release E's runbook rows**, in `references/runbook-rows.md`: only a deploy's landed proof gates
  the next step and each step verifies by a targeted read (L-E-38), a fallback setting gets a
  read-back row (L-E-56), a QA business read sits inside its audience (L-E-61), and the plan meets
  every row of release-conductor's plan check (L-D-56, L-E-12, L-E-47, L-E-54, L-E-59).

## Help and marketing this release makes untrue or adds (REQUIRED in a release plan)

The owners' rule HELP-MKT-IN-PLAN (Justin, 2026-11-24T15:00:51Z, amending P-post-release-help): "The
help and marketing are suppsoed to be apart of the rlease planning". A release plan carries this
section, one row per page, and a plan without it fails review (the plan's auto-review and
`vivreal-principal:reviewer`):

| # | Page (help slug or vivreal.io path) | Kind (help or marketing; update or new) | What the release makes untrue or adds | Plan rows | Publishes after (the deploy that changes the screens it describes) |
|---|---|---|---|---|---|

- **Both sites, each page its own row.** Every help page and every vivreal.io marketing page (home,
  pricing, features, the product and industry pages, comparisons, the connect-your-AI page) whose
  words a change makes untrue, and every new page a new feature needs. Find them by searching both
  sites for the feature's words, as `vivreal-content:help-page-producer` does, and say how you
  searched; "none" is a row with that search and its positive control.
- **Drafted during the release, published after the deploy.** Each row is drafted against the
  approved head by `vivreal-content:help-page-producer`, voice-passed by
  `vivreal-product:marketing-auditor` and reviewed while the release is built and walked, in the
  release's free slots, as the dev docs and skills passes are; only its publish waits for the deploy
  named in the last column. Release C planned its help pages only after the deploy and drafted 2 of
  its 41 pages during the release (L-C-36).

## The walk plan and its fix loop (REQUIRED in a release plan)

Every change maps to a walk row before the walk GO (P-walk-plan). The process tune-up (2026-12)
added these:

- **Every row has a `files:` column** (P-walk-plan as amended; W2, O-8): the files whose change could
  alter that row's result, each entry repo-qualified (`<repo>:<path>`), so a backend fix maps to its rows as well as a
  screen fix. hq's `vr-walk-phase` intersects this column with each fix's diff to pick a re-walk round's
  rows; a fix touching a file no row lists stops it with "uncovered file", and the planner adds a
  row (a plan delta, reviewed by changed section). A row with an empty or unqualified `files:` entry
  fails review.
- **The walk plan follows `vr-walk-phase`'s contract**, laid out in `references/walk-plan-template.md`:
  row tables with `Lane` and `files:` columns, a `## PRs` table, `## Files no row walks`, and one
  NOT WALKED table. The tool adds each lane's first not-yet-walked row as the round's end smoke lane,
  so each lane's broadest check goes first.

Release D added these:

- **A WebKit (Safari) leg on every row that tests click, focus, touch or keyboard behaviour**
  (WEBKIT-WALK-LEGS, release D, L-D-38), and a Firefox on macOS leg where the behaviour is a
  platform convention. The walk plan has a browsers column. WebKit and Firefox on macOS do not focus
  a button on click, so a list closed on `focusout` lost every Safari user's pick while Chromium
  passed it. A release plan's walk plan without those legs fails review.
- **A WB dry-start row is a named walk precondition** (release D, L-D-18): start the full stack once
  on the walk heads exactly as the walk runs it (production builds, every site, every flag), read
  `probe` 0 and every service ready, stop it, then ask for the walk GO; since W1 that is hq's
  `walk-preflight.js --dry-start`, and the GO quotes the hash `--ready-check` prints. Release D proved its harness
  on a smoke run only, and the walk stopped three times before its first row (about four hours).
- **Site checks are sampled, never every site** (SAMPLE-SITES-CONFIRMED, release D, L-D-39): a row
  or a gate that checks customer sites names a handful of affected sites (each changed part drawn
  at least once, found by a read of each site's composed sections) plus one unaffected control.
  "This code runs on every page" is not "every site is affected": a part switched off at publish,
  or an alt-text-only change that unit tests pin, adds no site. A plan step that composes or walks
  every live site fails review.

Release C added these:

- **The fix loop is WALK-THEN-FIX** (P-local-validate; release C lessons L-C-21 and L-C-06). The
  plan's "what passes, and what reruns after a fix" section says: one walker run walks every lane in
  plan order, pausing only at setup points (a stack restart, a tier flip, an owner action); it walks
  every row first, on the stack as it stands, filing each defect and going on; fixes are routed,
  built and reviewed in parallel; after the last row every approved fix moves into the stack
  together, then one walk over every failed row (and the rows each fix's rerun list names), repeated
  until every row passes. Never "re-walked at the next lane boundary" or a head move per fix. Each
  re-walk round is a phase `vr-walk-phase` generates from the reviewed plan (the failed rows, every
  row whose `files:` meets the fixes' diff, the end smoke lane), never a hand-written phase file or
  brief, and it needs no review of its own (O-8).
- **The NW list is one table** under a NOT WALKED heading, each line `NW-<n>` naming its row, which
  the walk briefs copy word for word: each not-walkable row with the reason and its named proof. A row that needs a Sentry event (the local portal sends none) or a
  key-mode Stripe event (`stripe listen --forward-connect-to` forwards only connected accounts'
  events) is on it, or has a harness path, before the walk GO. So is a row whose list read comes from
  the portal's own cache, unless it starts from a fresh profile.
- **Each changed screen's rules row** (`vivreal-knowledge:vivreal-portal-knowledge`,
  `references/ui-rules.md`) checks its icon-plus-label rows at 320 and 390 with the longest real
  words, REFUSE: a row that holds only an icon (TITLE-6, L-C-19); carries the accessibility check
  (section 16): the scan with each state named, and the task done by keyboard alone; and names each
  first-screen piece
  (a selling point, an offer, the recommended choice, a decision-changing line), measured inside the
  first screen at 390 and above the options it affects, REFUSE: below the fold or after the list,
  with the stacked order the design chose (PAGE-3, L-C-23).

## Plan traps the release B reviews found (walk them before the auto-review)

Each was a NEW CLASS blocker in a release B plan review (vivreal-hq
`docs/projects/next-release-B/review-*.md`). Walk the list over the plan before dispatching the
reviewer. The general forms are the shared-standards anti-pattern catalog's "Plan steps that cannot
run as written", "Plan rows that drift from settled answers" and "A guard narrowed to one read
with no tripwire".

**Steps that cannot run as written**
1. **A stop rule pinned to a remembered number.** A STOP said "54 of 60" from memory; the base
   measured 58, so its test failed and the STOP would have halted a correct deploy. Pin every
   threshold to the value measured at the base commit, with the command and its output beside it.
2. **A step the named workflow cannot do.** A plan cut a release "from the commit below" when the
   cut workflow only branches from `main`'s tip and takes no ref input. Read the workflow's inputs and
   its checkout step before writing a step that depends on them.
3. **An expected set the tooling cannot produce.** A preview's expected rows were written for one
   deploy path and applied to a stack whose deploy script also changes a stack tag (a Modify on every
   taggable resource). Write each expected set from a preview, or the script, of the SAME path.
   **A batch delta that adds a template change updates the pinned set in the same change** (release
   B backend delta review, NEW CLASS): a near-cap alarm's threshold joined a batch after its deploy
   step pinned "197 of 197 ids unchanged apart from the six alarms", so that step would have STOPPED
   a correct deploy. Whoever adds the change names the new rows in the deploy step and its proof.
4. **A stop action the repository's own gate refuses.** A STOP's revert would have dropped coverage
   under a floor set with zero headroom, so CI would refuse the deploy in the middle of an incident.
   Run every stop and rollback action through the repository's gates (coverage floors, size checks,
   required checks) on paper or by dry run, and write the companion change it needs into the action.
4a. **A standalone-migration gate kept inside a release that changes sites on purpose** (release E,
   L-E-02). "Every site equals its old answer" stops a correct release. When the migration joins a
   release, re-derive the gate: equal except the planned changes, listed per site; an unplanned
   difference still stops.

**Rows that drift from settled answers**
5. **A settled precondition whose design still says the old one.** When a precondition settles (a
   key found, a value decided), change every design line that states it in the same edit. A builder
   pins the design, and a rollback written for the old premise can now be destructive.
6. **One behaviour owned by a later row.** A behaviour built in one row and tested in a later one
   cannot go red at the later row's base. Give each behaviour one row that builds it and carries its
   red-at-base test.
7. **A row that reopens a question already closed.** Cite the closing record on any row that touches
   a settled question. A reopened one can undo a protection (blocking a default host that a
   certificate monitor and a crawler need).
8. **Scope beyond an owner answer.** A row the owner's answer did not name goes to the next release,
   or back to the owner as a question, never into the plan by default.
8a. **An owner rule applied from before the owner's latest answer on it** (release B final plan
   review, NEW CLASS). Read hq `decisions.md` to its last line before writing a rule into the plan,
   and cite the newest entry on that rule: a plan read the record only to an earlier line and routed
   walk finds by origin when the owners had just said "fix what fails the walk".
8b. **An owner decision that lands after the design was approved** (release E, L-E-01). Check every
   "unchanged" or "stays as it is" claim in the design against it. TOKEN-FIX-WITH-HOSTING (12-04)
   needed the parking path working; the approved design (12-03) kept parking on Amplify with no pool
   app, so the first site-less purchase would have failed.

**Guards that lose their fail-safe**
9. **A guard narrowed to one read with no tripwire** (release C F222 design review, 2026-11-18, NEW
   CLASS). A design swapped a coarse "any code read counts" for one precise read (a secret grant)
   and named two refusal paths, but a template that resolves the secret into an environment variable
   at deploy time needs no grant, so a real user would have been counted 0 with a false reason. When
   a row narrows a guard, list every way the one read can miss, give each a tripwire that fails
   toward counting or refusing, and pair it with a REFUSE test that plants the unseen case
   (catalog entry "A guard narrowed to one read with no tripwire").

**Releases staged across deployments**
10. **A repo deployed more than once in one release** (owner rule P-one-promote, amended 2026-11-18,
    during release B). Release B moved runtimes in tiers with day gates between repos, split each
    release-line API into a features promote and a runtime promote, and flipped alarms with
    follow-up promotes. From now, in every plan, the "Deployments per repo" table above says at most
    1 for every repo; runtime moves, alarm actions, help moves and IAM conditions join each repo's
    one batch; and a soak that must stay is a parameter or data flip after the deploy, never another
    deployment. Only release B's deployments already made before the owners' decision (hq
    `decisions.md`, 2026-11-18T16:48:03Z) are exempt.

## Task right-sizing & bite-sized steps

A task is the smallest unit that carries its own verification cycle and is worth a
fresh reviewer's gate. Each step is one action (2-5 minutes): write the failing
test / run it to confirm it fails / minimal implementation / run to confirm pass /
commit. For markdown/config deliverables, replace the test cycle with a concrete
verification (grep/load/chain check) and a commit.

## Plan document header

Every plan MUST start with this header:

````markdown
# [Feature Name] Implementation Plan

> **For agentic workers:** Execute task-by-task with the
> `vivreal-workflow:vivreal-subagent-driven` skill (invoke with that full
> plugin-qualified name, recommended: fresh `coder` per task + `reviewer` gate
> between tasks), or the `coder` agent via `/implement` / `/coordinator`. Steps
> use checkbox (`- [ ]`) syntax.

**Goal:** [one sentence]
**Architecture:** [2-3 sentences]
**Tech Stack:** [key technologies]

## Global Constraints
[project-wide requirements copied verbatim from the spec, one line each]

---
````

## Task structure, no-placeholders, self-review

- Each task: **Files** (exact create/modify/test paths), **Interfaces**
  (Consumes/Produces with exact signatures), then numbered checkbox steps with
  complete content, real code/content in every step, exact commands, expected
  output.
- No placeholders: never "TBD", "add error handling", "similar to Task N", or
  steps that say what without showing how.
- Self-review after writing: spec coverage (every requirement maps to a task)
  placeholder scan, type/name consistency across tasks. Fix inline.

## Auto-review (terminal: REQUIRED)

**Send it for review only when it is complete** (PLAN-DONE-BEFORE-REVIEW, release D, L-D-29). No
row may still wait on a design, a mockup, an owner answer or a read that decides its fix: designs
and mockups are drawn, reviewed and owner-approved, then folded into their rows, then the plan
gets ONE review. A row whose fix waits on a confirming read stays out, or is planned as the read
alone with its fix as a later fold. Release D sent a walk fix plan to review four times with six
rows marked `[WAITS MOCKUP]`.

**A fold revision keeps every passed line** (release D, L-D-44). Fixing a review's findings never
rewrites what that review passed: diff the revision against the previous one, restore any passed
line the fold dropped, and report the size of each changed section beside the fix list. A revision
that rewrote one section from 19.4 to 9.4 KB dropped 15 of 16 red-at-base tests the passed revision
had, and spent one of the three allowed passes.

**A delta is reviewed by changed section, and the reviewer computes which** (O-6, design 2.5).
Commit the passed revision and the delta, and name both SHAs and the path in the review brief;
never send a list of "what changed" in their place, because the reviewer hashes every section of
both revisions itself (`vr-section --hash <passedSha> <newSha> <path>`) and an unchanged section
keeps its PASS by that hash alone. So: a renamed, moved, added or deleted section is a changed
section, and a changed row of a shared-values or constants table reopens every section that uses
one of its values; write each shared value in backticks wherever a section uses it, so the tool
finds it. Edit only the sections the fix needs: a stray edit elsewhere reopens that section too.

After saving the plan and running the inline self-review, dispatch the reviewer
agent in **artifact mode** on the plan:

```
subagent_type: reviewer
prompt: Review the plan at docs/projects/<slug>/plan.md in ARTIFACT mode against
  docs/projects/<slug>/spec.md (and research.md if present). Check: completeness
  vs the spec/research, scope correctness (no creep, nothing missing), risk and
  blast-radius coverage, convention fit, missing edge cases / failure modes,
  testability of the plan, and every item of the vivreal-writing-plans skill's
  "Deployments per repo", "Runbook commands and STOP conditions", "The walk plan and its
  fix loop", "Help and marketing this release makes untrue or adds" and "Plan traps" lists
  (FAIL a plan that deploys a repo more than once in the release unless an owner exception
  is recorded in hq decisions.md, a release plan without the help and marketing section,
  a walk plan whose click, focus, touch or keyboard rows have no WebKit leg, a walk plan row
  with no repo-qualified `files:` entry, a walk plan `vr-walk-phase` cannot parse, a runbook row
  that misses a row of references/runbook-rows.md, a plan with a
  row still waiting on a design or an answer, and a fold revision that dropped passed lines). Verdict PASS or
  FAIL with section citations. Write to
  docs/projects/<slug>/plan-review-N.md.
```

- Surface the verdict to the user.
- If FAIL: fix the flagged items in the plan and re-review. Cap at 3 passes; a blocker still
  open after the third gets the planner's narrow fix for that blocker and a fresh reviewer on
  that change only (P-three-passes as amended), never a question to the user.
- The plan is "done" only when the reviewer returns PASS or the user explicitly
  accepts remaining notes. **This auto-review IS the plan review.**

## Execution handoff

After the plan PASSes review, offer:
1. **Subagent-driven (recommended)**, invoke the
   `vivreal-workflow:vivreal-subagent-driven` skill (full plugin-qualified name, the bare name does not resolve) to execute the plan in this session: a fresh
   `coder` per task, a `reviewer` gate (spec + quality) after each, and a final
   whole-branch `reviewer` pass.
2. **Coordinator-driven**, `/implement` (solo coder) or `/coordinator` (full
   gated bug/feature workflow).
3. **Inline**, implement tasks in this session with checkpoints.
