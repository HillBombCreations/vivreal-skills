---
name: fleet-concurrency
description: "How to run several agents at once without them starving each other or the machine. Read before dispatching more than one agent into the same repository, and before any agent runs a test suite, a dev server or a browser. Covers who owns the commit gate when agents work in parallel, the live agent cap (owner rule P-cap, never restated here) and the shared session budget, routing new finds to the agent that owns the area, one publisher per shared target and publishing a reviewed package at once, the shared ports, stash and scratchpad, and keeping the machine at a healthy load rather than pegged."
---

Parallelism here is limited by the machine and by a handful of shared resources,
not by how many agents you can think of. Exceed either and throughput goes down,
not up: runs hang, gates report another agent's result as yours, and the work has
to be redone.

## The commit gate, when agents run in parallel

The standing rule is that the local hooks are the only thing that reads code
before it lands, and **you never bypass them outside a named mode that authorises
it**: `portal-coder`'s PARALLEL mode, or its FOLLOWUP mode on a branch that already
passed the full gate (owner, 2026-10-06). That rule is not suspended here. What
changes is **who runs the gate**, not whether it runs.

**The portal has no full e2e gate (owner, 2026-10-10).** A portal release-head
check is eslint, both `tsc` configs, and every test file the release added or
changed; the local QA walks replace the full e2e run. Never schedule the full e2e
suite, the full vitest run or the smoke as a separate batch gate for the portal.

The pre-commit hook runs lint-staged, the unit suite and the coverage map. The
pre-push hook runs the repo lint, both type configs, the unit suite, the coverage
map and an end-to-end smoke. Each is expensive. Run several of them concurrently
on one machine and they contend for CPU and for the shared ports, and the honest
outcome is not a slow pass, it is a hang.

So, when more than one agent is working the same repository as part of one
coordinated batch:

- **The orchestrator owns the gate.** It runs the one gate once, at the end, over
  the accumulated diff: the hooked push for a backend, the release-head check above
  for the portal.
- **Each agent writes the tests its change needs and runs only those files, by
  name.** Never the whole suite, the coverage map or the smoke: those are the
  contended runs. A targeted run of your own test files is cheap and is how you
  establish red (the `shared-standards` red proof).
- **Each agent still runs lint and the type check on its own files.** Those are
  cheap, local and do not contend.
- An individual agent may skip the commit hook **only** when an orchestrator has
  explicitly taken ownership of the gate for that batch and dispatched it in a
  mode that says so (PARALLEL or FOLLOWUP for the portal). That is the whole
  exception. An agent working alone never skips it, and "I was in a hurry" is not
  an orchestrator.
- **The orchestrator must actually run it.** A gate nobody ends up running is
  worse than a gate every agent ran slowly, because the record says it passed.

If you find yourself reaching for a hook bypass and no orchestrator has claimed
the gate, stop. You are about to make an ungated change look gated.

## The shared resources, and what each one does when contended

**Fixed ports.** The portal's test server and its mock upstream sit on fixed
ports, and the runner is configured to reuse an existing server. That means one
worktree's server can serve and test **another worktree's code**. The failure is
not only starvation: it produces **false passes**, where an agent's suite goes
green against a tree that is not the one it changed. If a step needs a running
portal, serialize that step across the whole batch, and identify a running server
by its **path**, never by the package banner, because the portal's package name
does not match its repository name.

**`VR_HARNESS_OFFSET` gives a targeted portal e2e run its own ports.** The harness
reads it as an integer from 0 to 400 and shifts the app port, the mock-upstream
port and the Next dist dir for that run (portal `e2e/fixtures/harnessPorts.ts`;
offset 0 is the historical pair, and a bad value throws rather than falling back to
0). v7 reviewers ran targeted e2e at small non-zero offsets while the default ports
stayed free. A second agent running targeted e2e sets it. The pre-push gate still
binds the defaults, so it stays one at a time.

**One stash, shared across every worktree.** Worktrees share the common git
directory, so they share one stash stack. lint-staged stashes. Two agents
committing at the same moment pop each other's work. Serialize any commit that
triggers lint-staged, or take the orchestrator route above.

**One browser session.** The browser profile holds a real signed-in session, and
only one agent can drive it. A second agent driving it sees tabs it did not open
and pages that navigate under it. Dispatch exactly one browser-driving agent at a
time, and tell it to stop and report rather than fight a page that moves on its
own.

**`node_modules` does not follow a branch.** Switching a worktree's branch leaves
the installed tree alone, so declared, locked and installed can all disagree, and
a version mirror test then fails in a way that reads as a real product gap. Print
all three before trusting anything, then reinstall from the lockfile.

**The session's env file grows with every SessionStart** (release E, L-E-05). A hook that appends to
`CLAUDE_ENV_FILE` with no presence check adds its lines again at each compaction: after about 29, the
npm-token hook's `npm()` and `npx()` wrappers were 58 lines (7,134 bytes), and the Bash tool refused
every command, for the main thread and for every agent started after the last compaction. A hook
writes its lines only when the file does not already hold them, with a test that two SessionStarts
leave one copy (the npm-token hook's fix: `vivreal-workflow` hooks). When Bash refuses every command
in a long session, dedupe that session's `session-env/<session>/sessionstart-hook-*.sh` to one copy
of each definition.

**`npm` in this Bash is a function, so a wrapper first on PATH never runs** (release E, L-E-55). The
npm-token hook defines `npm` and `npx` as shell functions, and a function beats every PATH entry. To
run a wrapper or shim, call it by its full path, or `unset -f npm npx` in that same command; test a
wrapper's refusals by its path, never through bare `npm` (PS-16 prep installed a registry package into
`_ops` that way). How to test a PATH shim at all: `shared-standards` `references/dependencies.md`
(L-D-58).

## Keeping the machine healthy

**Watch the real load, not a spot reading.** An instantaneous processor sample is
spiky and has read 100 percent on a machine that was 4 percent busy. Measure a
per-process delta over an interval before concluding anything, and suspect your
own leftovers first.

**Sweep for orphans, and do it routinely rather than once.** Long agent runs
leave things behind: dev servers on the fixed ports, browser processes with no
driver, test runners whose parent is gone, and **recursive directory walks that
outlived the question they were answering**. That last one costs out of all
proportion here, because a recursive search crosses every worktree and every
`node_modules` inside each, and there are many. Two such leftovers were once the
top consumers on this machine while a spot reading was being blamed on something
else.

A dev server left on a fixed port is worse than idle: the next agent reuses it
and tests the wrong tree.

**An agent cut off by a usage limit leaves its shells running** (release C, L-C-05).
One sat for hours blocked on input in front of a scripted file edit, in a worktree
another agent then reviewed and approved, so the edit could have landed under the
approval. Before anyone resumes that agent, or reviews or merges a worktree it used,
list the processes whose command line names that worktree (the report half below,
with the worktree path as the filter), stop them, verify they are gone, and check
the worktree is clean at the head the agent reported. The same goes for any load
harness a dead agent left running (a stress, soak or benchmark loop): stop it on
resume. And every load harness you write ends itself on a time limit (a deadline it
reads at start), so a cut-off can never leave it running.

`scripts/sweep-orphans.ps1` does this. It reports by default and kills only with
`-Kill`. On macOS or Linux the report half is
`ps -eo pid,args | grep -E 'next (dev|start)|vitest|playwright' | grep -- "$VIVREAL_REPOS"`. Run it before dispatching a batch and again between phases, and pass
`-Protect` the worktree path of any run legitimately in flight.

**The rule that makes a sweep safe, and it is not optional.** "Its parent has
exited" is **not a signal by itself on Windows**. `csrss`, `wininit`, `winlogon`,
the service hosts and most vendor background agents all have exited parents by
design. A first version of that script duly listed `csrss.exe` as a kill
candidate, and killing it bluescreens the machine instantly.

So orphanhood is only ever considered **inside a candidate set** of things an
agent run actually spawns, with a second independent denylist refusing system
processes whatever the signals say. A browser counts only when something is
driving it, which a person's own browser never is. If you write your own sweep,
build both guards before you build the detector.

Three signals, none sufficient alone: orphaned within the candidate set, busy
measured as a **delta over an interval**, and walking a path recursively. **Age is
not a signal.** An editor open for three days is fine.

**Stop only what you can prove is yours, by pid, never by name** (release D, L-D-31). A walker
ended its own hung call by stopping three `python` processes by name; only one was proved its own,
and a package publisher and a reviewer were running beside it. Record the pid of every process you
start (a pid file in your work folder), stop by that pid (`taskkill /PID <pid> /T` on Windows,
`kill <pid>` elsewhere), and never by image name (`taskkill /IM`, `Stop-Process -Name`, `pkill`,
`killall`). Anything else you find is listed in your report with its pid and command line, for the
main thread or its owner to stop (P-shared-checkout); the sweep script's `-Kill` is the main
thread's, between phases.

Kill, then **verify it is gone**. A kill that silently failed reads as a clean
sweep. And anything killed mid-run leaves residue that poisons the next run: a
killed smoke leaves a server on its port and a test build directory behind, so
remove both.

**The walk that costs the most is the one that excluded downstream.** The single
worst leftover measured here was a recursive search that filtered `node_modules`
out of its RESULTS rather than out of its TRAVERSAL, so it kept descending into
every dependency tree in every worktree. It had burned thousands of CPU seconds
over hours by the time anyone looked. Prune at the source, and treat a search
that is still running minutes later as a bug rather than as thoroughness.

**At most TWO heavy local runs at once (owner rule P-heavy-runs), whatever the agent
count.** Heavy: a full suite, a red proof, a fleet build, a render diff,
`kit:validate`. Before starting one, sample the CPU over an interval (on Windows
`Get-Counter '\Processor(_Total)\% Processor Time' -SampleInterval 5 -MaxSamples 18`,
never one `LoadPercentage` read); if two heavy runs are already going, queue it or
do light work first. A renderer fleet build and render diff run alone (W-FASTPUB,
owner 2026-11-12). **Stop a walk's local stack as soon as nothing uses it**, and
start it again for the next walk: an idle walk stack beside a portal review, a red
proof, real-mongod tests and a renderer suite pinned the CPU for minutes on
2026-11-12, and a coder's run took over two hours. **A timeout under load is a load
signal, not a result:** re-run that test alone on a quiet machine before calling it
a failure. **Inside WSL the limit is ONE heavy build at a time** (release C, L-C-25):
two release lanes' webpack builds at once took WSL's memory to 16 GB and hung it, and
`wsl --shutdown` hung too; only `wsl --shutdown --force` cleared it. Lanes sharing a
machine take the WSL build turn one after another.

**Keep room on the CPU** (Justin, 2026-12-24: "make sure ... that the cpu isn't throttled things
won't work as well at full usage"). Two heavy runs is the ceiling; a busy machine takes fewer. Before
a heavy run, and while agents run, read the average over 90 seconds: the `Get-Counter` line above,
`top -l 19 -s 5 -n 0` on macOS, or `vmstat 5 19` on Linux (100 minus the `id` column), skipping the
first sample on those two. At 85% or more, start no other heavy run until it drops. A lone heavy run
finishes, however busy the machine is. If two are going and it stays there, the main thread asks the
agent that owns the one easiest to repeat to stop it by its own pid, never a release step or a timed
run. On Windows, read the speed limit beside it
(`\Processor Information(_Total)\% Performance Limit`): under 90 the machine is slowing itself down,
from heat or power, and a timing or a timeout measured then proves nothing. On macOS,
`pmset -g therm` may show a speed limit; if it shows none, skip this check.

**Free memory before a long browser loop** (release C, L-C-43). Two help-publish read-back loops
were killed by the harness for low memory (Windows' Optimize Drives held 6.4 GB, plus about 10 GB of
cache), leaving groups written but not settled. A loop that settles or reads back runs one headless
browser at a time and closes it between rounds. Before a long publish or loop, the coordinator reads
free memory (`(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory`, in KB) and, when it is
short, names the owner's maintenance task that holds it for the owner to pause; it never stops a
system service.

**On Windows, every process you start hides its console** (release D, L-D-20). A walk opened a run
of terminal windows on the owner's screen, because a detached launcher gives every child started
without `windowsHide: true` its own console. Every `spawn`, `execFile`, `execFileSync` and `fork`
you write passes `windowsHide: true`; PowerShell starts with `-NoProfile -WindowStyle Hidden`; a
`Start-Process` names `-WindowStyle Hidden`. Detail: `shared-standards` `references/windows.md`.

**Prefer fewer, longer-lived agents to many short ones** when they contend for
the same repository. The coordination cost is real and it is paid in wall clock
either way.

## Budget and collisions

**At most the live `agent-cap` agents at once, per machine (owner rule P-cap, vivreal-hq `docs/standards/process.md`).** The number is the key `agent-cap` of hq `docs/standards/live-values.md`, printed at session start; it moves often, so it is never written here. Count every coder, reviewer, researcher, walker, publisher, ledger agent and plan-editing agent, any resumed agent, and any agent whose own background run (a suite, a red proof) is still going. A granted extra slot replaces a freed one, it never stacks. A lowered cap never stops a running agent; it applies to the next dispatch. Only one agent at a time may drive the shared Playwright browser. Which work takes a free slot is the slot check in `vivreal-workflow:release-conductor` (P-release-focus, P-idle-slots).

**Fan-out inside an agent:** at most three children, run in the foreground, and never a nested fork. A child that would fork again reports instead.

When a slot
frees, start the next item rather than idling. Restarting an agent that crashed (a
login error, a dropped connection) is not a new dispatch. A "stalled" notice describes the
output stream, not the process: before relaunching, check the agent list and that agent's
working directory for new writes, because a relaunch beside a live agent in the same directory
races it toward the same irreversible step. Prefer handing new work of
the same kind to an agent about to finish in the same repository over a fresh
dispatch.

**A step at 0 CPU for minutes: read its process tree before waiting longer** (release C,
L-C-39). An hq docs tool's `git ls-remote`, run with no deadline, sat at 0 CPU for over an hour
while the run looked busy. When an agent's step shows no new output and no CPU for a few minutes,
walk the processes under it (Windows: `Get-CimInstance Win32_Process` by `ParentProcessId`, down
from the step's process; elsewhere `ps -eo pid,ppid,etime,time,args`) and measure each leaf's CPU
as a delta over an interval. A leaf that is a network call (`git`, `gh`, `ssh`, `curl`) with no
delta is a hang, not slow work: stop it, record the step VOID with that reason, and re-run it with a
deadline (`vivreal-workflow:shared-standards`, "Network git calls"). A leaf whose CPU moves is
working; keep waiting, bounded. After a timeout (exit 124), list the processes again: Git Bash's
`timeout` may not kill `git.exe`'s grandchildren (`git-remote-https`, the credential manager), so
stop any left behind.

**Route every find at once (owner rule P-route-finds).** The moment a walk, review or
coder surfaces a new item, hand it to the running builder that owns that repository or
area by SendMessage ("after your current commit, do X in the same run, then report
once"), and do the same when work becomes ready because a dependency landed (an
approved block, a published package, a verdict). Dispatch a new agent only when nothing
owns it and a slot is free. Never hold finds for a later batch, except in a release's
final stretch, where the ship rule decides (P-ship-first: an approved repo is not
reopened, and non-blocking finds go to the backlog with their evidence). Walkers append each defect to a live `*-defects.md` as
they find it, and the coordinator watches that file (one background wait, not a poll
loop) so research and fixes start mid-walk. There is still one retest at the end.

**A message may narrow or add same-scope work; a widened authority needs a fresh
dispatch.** Merge, release, a production write, a real-account action, or the
owner's go for any of them, goes in the FIRST prompt of a new dispatch. An agent
correctly refuses a go relayed as a mid-task message (v7 release engineer,
2026-10-20), and every write agent does the same, not only the release engineer
(v7.1). So when the owner approves a one-shot in the main thread (a single
production command, a change set, a typed-confirmation script), the coordinator
runs it itself rather than relaying the go to a running agent, then hands the
read-back to the agent that owns the work.

**The session budget is shared, and it kills every agent at once.** Nine agents
fanned out on 2026-10-04 drained it and seven died together mid-work, two with code
uncommitted and one holding a live security fix. Disjoint files are a correctness
argument, never a capacity one. So: priority order (security and live breakage
first, then deadlines, then the rest), tell every agent to commit early and often,
and keep a recovery snapshot current so a budget death costs a status check, not
the work.

**Collision decides which agents may run together; the budget decides how many.**
Hold an agent back when it would share a working tree, a Playwright session or
storage state, a fixed dev-server port, or the same live document with a running
agent. Agents in different repositories, databases and buckets run together freely.

**One publisher per shared target.** The template registry (`site_templates` plus
the template bucket), the live vivreal.io CMS, and any npm publish are single shared
targets. Exactly one agent publishes to each at a time, and it publishes from merged
`master`, never from a feature branch while sibling PRs are unmerged; a cleanup
agent once republished three kits from its own branch and the registry served
already-removed content for four minutes.

**Publish a reviewed package at once; consumers move in their own repo's PR (owner
rule P-packages).** A shared `@hillbombcreations/*` package is published as soon as its
PR passes review (standing approval) and is verified on the registry. A consumer that
needs the new version is bumped in its own feature PR; every other consumer is bumped
by the next builder working in that repo, on that repo's batch branch, never by a
bump-only PR. Each dispatch into a consumer repo names the versions to bump there and
the procedure (a surgical lockfile patch, never `npm install` on Windows), and a plan
that publishes a package lists every consumer, the version it moves to and the PR that
moves it. An agent that needs a package change mid-build reports it; it never
publishes on its own. Publishing is `package-publisher`.

**Namespace the scratchpad.** It is shared by every agent and session. Write
`scratchpad/<task-slug>/<file>`, never a generic name (`count.py`, `out.txt`,
`after.json`), and treat a scratch helper as untrusted between invocations: a
sibling can overwrite it with different code that still prints a plausible number.
That includes PR bodies: in v7.1 a PR body was overwritten through a shared
`pr-body.md`. Name every file uniquely (`<repo>-<branch>-pr-body.md`), and read
it back before `gh pr create --body-file` or `gh pr edit --body-file`.

**A tool's own output goes to your scratch folder too, never the session's folder** (release D,
L-D-04). The session's folder is often an owner's checkout: the Playwright MCP, with no
`PLAYWRIGHT_MCP_OUTPUT_DIR`, had left about 168 snapshots, logs and a token download copy in
`.playwright-mcp/` there. Give every file a tool saves an absolute path in
`scratchpad/<task-slug>/`, check the machine variable before the first browser call, and move
anything a tool left in the session's folder out to your scratch folder after the run
(`shared-standards` `references/browser-tool-output.md`, with its check and control).

**Never `git reset --hard`, `git stash`, `git checkout --` or `git restore` a file
you did not write.** An unexpected change in a repository you share is someone
else's uncommitted work, not your debris. Commit with an explicit pathspec
(`git commit --only <paths>`): a bare commit also sweeps a peer's already-staged
files into yours.

**Tell the FIRST agent too.** When a second agent is dispatched into a repository
that already has one, send the coexistence rules above, and each agent's owned file
list, to the agent already running. A rule that reaches half the participants
prevents nothing; the agent dispatched first is the one that did the damage.

## Sizing a batch

- Agents that only **read** files, in different areas, parallelise freely.
- Agents that **write** to different repositories parallelise freely.
- Agents that **write** to the same repository need separate worktrees and a
  single owner for the gate.
- Agents that need a **running server or a browser** run one at a time, always.
- A read-only audit and a writing agent in the same repository is safe only if
  the reader reads committed refs rather than a working tree, because the writer
  is changing the tree underneath it.

## Run records outlive the session

Any agent that changes shared state (merge, publish, deploy, data write, gate
verdict) writes one record per step where a later session finds it without this
transcript: the change's PR (private repositories only), the batch's run-record
issue in vivreal-hq (one private issue per release batch, "Run records,
<batch>"), or the ops folder's `runs/`. A record that is only in a report or a
transcript is not a record. A session that resumes a batch reads those records
first, before any re-run, re-proof or triage note, because triage notes lag what
actually ran: on 2026-11-04 a resume session called a recorded index build "not
recorded" while the PR comment holding it had been there for hours.

**Watch a run record by its line count** (release C, L-C-25). On Windows, Git Bash
`tail -F` on a run record written by the lanes' record script delivered no line in
an hour while lines were appended, so a lane's request waited 1 hour 40 minutes.
Poll `wc -l` against the last line handled and print the new lines with `sed -n`
(`vivreal-workflow:release-conductor`, `references/deploy-day.md`).

## The habit that makes all of this checkable

A check that cannot fail is not a check. When you assert the machine is healthy,
name what you measured and over what interval. When you assert a port is free,
show the listener list. When you assert a suite passed, say which tree it ran
against and how you identified it, because the shared-port trap means a green
run is not self-evidently **your** green run.
