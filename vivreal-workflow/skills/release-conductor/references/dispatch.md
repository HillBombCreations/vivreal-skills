# Dispatch: what a brief carries

The detail behind `release-conductor` section 3. The template every dispatch fills is
`vivreal-workflow/references/dispatch-template.md`; this file holds the rules a brief kept missing.
Each is a release B, C or D slip; the lesson id names it in that release's `progress.md` Lessons.

Contents, in order: Shape and size; What a brief must say; Plans and their reviews; Packages and
site checks; Content and help.

## Shape and size

- **One builder per repo takes the repo's whole list in one dispatch and one run** (BUILD-D-ONE-GO,
  release D, L-D-11; P-one-builder, P-build-then-review). A plan's parts are only an order inside
  that run; a part that waits on an outside input is finished by the same builder by resume. Then
  one reviewer reviews the whole batch once. Never a dispatch per part, never a review per part:
  release D's plan split the portal into P-1 to P-12 with "a delta review per part", and three plan
  reviews passed it.
- **Size a builder's brief to one context, and plan the continuation runs up front** (release D,
  L-D-34; release E, L-E-08; P-one-builder). Release D's portal list (about 25 rows) ran three portal
  coders out of context room, each restart re-reading the plan; CMS E-B1 (about 30 rows) spent 363k
  tokens on its first rows and stopped with no push, and its two continuations finished 3 and 1 rows
  while re-reading the plan. So, before the first dispatch, count the rows and the reads each needs;
  over the run budget (dispatch template field (1)), write the first brief as run 1, run 2 and a
  final run on one branch, saying so, so run 1 leaves its tooling for the next. Each run is a fresh
  dispatch that reads the progress file and the row cards the main thread copies verbatim from the
  plan, so it opens no plan file. Main E-B2, briefed that way as four runs, was the first.
- **A long builder's brief keeps its context light** (post-release D and E, 2026-12-24; the measure is
  `slots.md`, "Is it progressing?"). Tool output is what fills it: nearly half of the engine builder's
  tool results were over 8,000 characters. The brief sends every test, sweep and build to a log and
  prints the last 20 lines and any failures, never a sweep's rows. It names the parts to read: the
  progress file's last handoff, open questions and rows for this run, and the one section needed from
  an earlier brief. It never cancels a skill the agent's own definition says to load; it says: "Load
  the skills your definition names, once, at the start. Load no others, and after a refill open only
  the section you need." The run ends where its rows end, never on a refill count. The engine's run 2
  was briefed with five rows and eight leftovers from run 1, then took five routed finds. Once a run is
  full, a find still goes to the builder at once (P-route-finds), as a ROUTED-FIND row for the next run.
- **Every long reader appends row by row, summaries last** (release D, L-D-02). A scope reader that
  wrote its file only at the end lost everything to a usage limit. Every brief for a long read,
  audit or build names a progress or output file the agent appends to as each row is done, with any
  summary, count or JSON written last, so a cut-off run resumes from the file.
- **A handshake the main thread must answer is a file or a GO in the brief, never a message**
  (release D, L-D-33). A builder or walker has no SendMessage tool: "SendMessage the main thread
  NEED-HEAVY and wait for HEAVY GO" stopped a portal builder short of its guard run. Use the inbox
  handshake (a `vr-need` file in `$VIVREAL_REPOS/_ops/inbox/<release-or-task>/`, the `DONE-` file the
  main thread writes beside it after checking; SKILL.md section 3, "One inbox, one watch"), or put
  the GO in the brief (a heavy run beside one other heavy user).

## What a brief must say

- **A brief names a worktree for every repo it touches, never a clone at the root** (release B,
  L-B-45; release C, L-C-01, F641). The hq clone IS an owner's own checkout, and so is every clone
  beside it: on 2026-11-20 three agents ran a read-only fetch or command in the hq clone although
  the same brief said to run nothing there, and on 2026-11-21 three more (a fetch, a worktree add
  and remove, a `git show`). Every brief names the worktree path under `$VIVREAL_REPOS/_wt/` for each
  repo (for hq reads, `$VIVREAL_REPOS/_wt/hq-main`), made by the main thread before the dispatch when the
  repo has none, and says plainly that nothing runs in a clone. The vivreal-workflow owner-checkout
  guard refuses a subagent's command in one (shared-standards, "Path resolution").
- **The main thread runs nothing in an owner's checkout either** (release C, L-C-11, a repeat of
  L-B-45). The guard lets the main thread through, so this one is a habit: on 2026-11-23 the main
  thread ran a read-only `git status` in the hq clone to see whether a file had local edits. Ask the
  owner instead, or copy the file to your scratch folder (a `cp` started from that folder) and
  compare `git -C "$VIVREAL_REPOS/_wt/hq-main" hash-object <the copy>` with
  `git -C "$VIVREAL_REPOS/_wt/hq-main" rev-parse origin/main:<path>`.
- **A brief names the dev docs the change touches, as a map to verify** (release D, L-D-13). Run
  `npm run docs:impact -- <repo>:<path>` (and `docs:route` for a symptom) in the kept hq worktree on
  the changed paths, and name the documents, use cases and pinning tests in the brief. The agent
  treats them as a map of downstream effects, not proof: each claim it relies on is checked at the
  deploy line, and a document found untrue becomes a DOC row. Release D found blast radius late
  (F814's four layouts, F792's C-5, the counter writers in UPG) from code reads alone.
- **No brief lets a command print a credential** (release D, L-D-46). A read-only audit assumed the
  campaigns account's role and printed the temporary session token into its transcript. Every brief
  that reads another account says: capture `sts assume-role` output into the environment without
  echoing it, select only non-secret fields with `--query`, and never run a credential-returning
  command with its default output (the dispatch template's field 7).
- **A brief for a second deploy of a stack names every owner rule that covered its first** (release
  D, L-D-61), and asks the owner up front when a rule's scope is set by row id. F253's v2.27.1 brief
  said the metric-filter rule covered D2 to D7 only, so the deploy was set to STOP on the 22 no-op
  MetricFilter rows every CMS deploy shows; the release engineer asked, and the owner extended the rule.
- **A brief to run a dormant path, or fix its first break, asks for one full trace first**
  (P-dormant-path; release E, L-E-49). For a path that has not run in production for a long time (dormant
  code, a first-ever run, no recent test or walk), the brief asks for one end-to-end trace before
  anything runs: every step's calls against what AWS, Stripe and the database require today, and every
  state the record and the screen can end in; the fixes then land together, in one review and one
  deploy. The domain purchase saga (written 2026-05-06, first run 2026-12-18) broke at RecheckChoice,
  was fixed and deployed, then broke at RegisterDomain on a Route 53 contact type: one break per
  attempt, each a live order and a page to the owners.
- **A mockup or design brief names its demo business, checked absent** (release D, L-D-08). Two
  designers told "demo data only, never a real customer's name" both used a real customer's live
  site in ten mockups. The brief names the demo business itself, checked absent from `Vivreal.groups`,
  `pod_01.sites` and `pod_02.sites` by name with a positive control (the same query finding a name
  known to be there), and every mockup review searches the files for live business and site names.
- **Briefs for a screen name the owners' UI rules** (release B, L-B-46). A design, review or walk
  brief that touches a portal or customer-site screen names `vivreal-knowledge:vivreal-portal-knowledge`
  `references/ui-rules.md` (the index of the core and its topic files), the topic files its rows
  need, and what each agent owes against them: `vivreal-principal:designer` reads every ui-rules file
  in full, cites the rule ids per screen and checks its recurring misses; `vivreal-principal:reviewer`
  runs its UI-rules row (artifact rubric 4a for a design, workflow item 2a for a diff);
  `vivreal-product:qa-walker` gives every changed screen a rules row in the walk plan. A
  `vivreal-product:regular-user` brief never names the rules (it must stay naive); it asks for the
  screen's title, the view and a screenshot with each confusion, so the reviewer can map it.
- **Every WSL step in a brief starts by changing into the worktree** inside one quoted login-shell
  command, `wsl.exe -e bash -lc 'cd /mnt/<drive>/<clones>/_wt/<worktree> && <command>'`. A bare `wsl ...`
  runs in the folder the Bash call reset to, which is often an owner's own checkout, a plain
  `bash -c` runs the Windows npm, and without `-e` an outer shell expands every `$` there first. A
  brief puts a long step in a script file, and for a worktree WSL git cannot read it names a clone
  made from a `git bundle` on WSL's own disk, never a Windows install as the fallback. The rest is
  in `vivreal-workflow:shared-standards`, `references/wsl.md`.

## Plans and their reviews

- **A plan is sent for review only when it is complete** (PLAN-DONE-BEFORE-REVIEW, release D,
  L-D-29). No row may still wait on a design, a mockup, an owner answer or a read that decides its
  fix. The order: designs and mockups drawn, reviewed and owner-approved, folded into their rows,
  then ONE review of the whole plan. A row whose fix waits on a confirming read stays out of the
  reviewed plan, or is planned as the read alone with its fix as a later fold. Release D sent a walk
  fix plan to review four times with six rows marked `[WAITS MOCKUP]`.
- **A fold brief asks for verbatim keeping and a size report** (release D, L-D-44). A plan's fold
  revision keeps every line a review already passed: it diffs against the previous revision and
  reports the size of each changed section. Release D's 1.103.4 plan revision 3 fixed its blockers
  but rewrote section 4 from 19.4 to 9.4 KB, dropping 15 of 16 red-at-base tests the passed revision
  had, which spent one of the three allowed review passes.

## Packages and site checks

- **A renderer publish brief scopes both of its gates to the affected sites** (P-template-validate
  and P-fleet-diff as amended by SAMPLE-SITES-CONFIRMED, hq PR #169; release C, L-C-03; release D,
  L-D-32, L-D-39). A read of each site's composed sections finds the sites whose pages draw a
  changed component; the render diff covers a handful of them (about five or six, each changed part
  at least once) plus one unaffected control, and the report shows the list, how it was read and the
  control. "This code runs on every page" is not "every site is affected": a part switched off at
  publish, or an alt-text-only change that unit tests pin, needs no wider diff (GATE-1033-AFFECTED-ONLY).
  A change that reaches every site is checked the same way, on a sample, never the whole fleet. The
  **Studio gate** runs on the candidate only, scoped to the kits that draw a changed component plus
  one control kit; never a baseline run of the published engine, which already passed when it
  shipped (EXPEDITE-1032). `vivreal-workflow:package-publisher` carries the steps.
- **A kit stage brief quotes the plan's head and hashes for each stage, never "master"** (release D,
  L-D-64). The first K1 brief said "from origin/master" against a plan that staged each kit from its
  own merge SHA at pinned hashes; a later merge had changed all four kits, and the stager stopped at
  gate 2 with nothing staged until a fresh dispatch named the SHA and the four hashes.
- **A publish brief names one real-browser probe of any new popover or list placement** (release
  D, L-D-47). Engine 1.103.4 passed its reviews with a list measured before its rows drew, because
  every DOM test set the sizes by hand; a placement is proven in a real browser before the publish.
- **A find in a package whose next version has not published goes to its running builder**
  (FEATURE-TABS-FIX-IN-1035, release D, L-D-48; P-route-finds). While a publish is being built, a
  small find in the same package, even a pre-existing one or a reviewer's note, is fixed in that
  version: one head, one delta review. Ask first only if it changes an unapproved look or words, or
  adds hours to a deploy-today window. P-ship-first holds again once the version is out.
- **A script policy flip runs on its own pin** (release D, F638). The hq flip tool
  (`packages/fleet-ops/script-policy-flip`) now writes its run record on Ctrl+C (status
  `interrupted`; a second Ctrl+C still exits at once), and its rebuild `--apply` requires the dry
  run's `EXPECT rebuild=<n>,commit=<sha>,sha256=<app list hash>` line. A brief for a flip or a
  rebuild quotes that pin from the reviewed dry run.

## Content and help

- **Content adds go through the product's own screens** (P-content-through-ui). A new help page, a
  blog post or a collection item is added in Studio or the portal's content editor by an agent
  acting as an owner would, signed in as `vivreal-knowledge:vivreal-accounts-and-writes` says, under
  the owner's GO quoted in its dispatch; for a help or vivreal.io page that agent is
  `vivreal-content:help-page-producer`. Brief a one-off database script
  (`vivreal-workflow:ops-one-shot`) only for a step those screens cannot do, and name that step and
  why in the brief.
- **A help producer's PLAN revision may be a resume; every PUBLISH APPLY and every ADD is a fresh
  dispatch** (release B, L-B-39) whose first prompt quotes the owner's GO verbatim (P-go-form) and
  pins the reviewed plan's sha256. A PLAN needs no GO (release D, L-D-09: the GO is for the APPLY,
  and names the plan's sha256 of the committed LF bytes). A GO relayed into a resumed producer is
  refused by design, as a release engineer's is (section 7 of the skill). Ask a producer to fold
  review notes only BEFORE the review that passes its plan: a fold after it makes a new plan sha,
  which that pass no longer covers, so a delta review is owed before any APPLY.
- **An APPLY whose order includes a Studio Save all waits for the owner's Studio-tabs word** (release E,
  L-E-64). Before the dispatch, get the owner's word that their Studio tabs on that site are closed and
  record it with its time (P-go-form); an agent cannot read it, and the F4 r2 APPLY stopped at that
  precondition until F4-STUDIO-TABS-CLOSED.
