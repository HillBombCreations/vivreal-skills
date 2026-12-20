# Walks: the defects watch, the machine and the clean-up

The main thread's steps while a QA walk runs, moved out of `release-conductor` section 5 (which keeps
the walk's shape: one walker run, every row first, then the fixes). Each step is a release B, C or D
slip; the lesson id names it in that release's `progress.md` Lessons table.

**The harness is tracked in hq, `packages/fleet-ops/e2e-local/walk/`** (release D, F744; read its
`README.md` at `origin/main` in the kept hq worktree). Release C's harness lived in 14 untracked copies;
now one per-walk config file (`walk.config.json`, made by `walk/init.js`) holds every path and id, the
stack starts detached with `walk/start-stack.js`, the stack handshake is `walk/coordinator.js` (a
tested state machine), and `keepawake.ps1`, `ports.ps1` and `procs.ps1` keep the machine awake, name
each port's listener and list every process naming a folder. The rules below are the main thread's
side of it.

- **Every business the walk visits is a group in its config before a walker signs in** (release D,
  L-D-51). Check the walk plan's list of businesses against `walk.config.json`'s groups and add any
  missing one, a sweep added mid-walk included, before that walker signs in: the restore clears only
  the config's groups, and the recorder does not yet log an upgrade write outside them (a harness
  backlog row). Release D kept one unlogged row that way.
- **A main-thread walk script that writes production records its writes where the clean-up reads**
  (release E, L-E-41). The R2a window's `p2a-promos-window.cjs` (operator `rewalk-e-2a-flip (main
  thread)`) wrote production directly, past the launcher's write recorder, so the after-walk clean-up
  could not attribute its rows and refused them. Every direct production write a walk makes goes into
  the record the clean-up reads, or the clean-up names that writer's operator from the start
  (`vivreal-workflow:ops-one-shot`).
- **Watch the inbox and the defects file, do not wait for messages.** `vivreal-product:qa-walker`
  has no SendMessage, so never ask it to message the main thread. Its requests are `vr-need` files
  in the walk's inbox folder, `$VIVREAL_REPOS/_ops/inbox/<walk>/` (W5): the ONE folder every walker
  brief names, so no request sits in a lane folder the watch does not cover (release E, L-E-27: a
  `<lane>/NEED-sync-<point>` file sat 22 minutes unseen). The inbox watch is release-conductor
  section 3's, armed when the walkers are dispatched. Beside it, arm Monitor on the live defects
  file, `tail -n 0 -F <walk>-defects.md | grep --line-buffered -E "^## |NEED-"`, and route each
  defect as it lands (release-conductor section 3); the `NEED-` in that pattern catches the
  coordinator's stack lines. A `tail -F` watch that delivers nothing
  while the file grows is a dead watch, not a quiet walk: on deploy day the same watch on a run record
  delivered no line for an hour on Windows (release C, L-C-25), so check the file's line count at
  every re-arm and switch to the line-count poll of `references/deploy-day.md` when they disagree.
- **Every re-arm reads the gap first** (release C, L-C-08). The watch expires (every 30 minutes on
  2026-11-23), and a `NEED-TIER-FREE` line written between one watch ending and the next waited 42
  minutes. Before arming again, grep the file for `NEED-` and `## ` lines newer than the last one
  you handled, list every inbox `NEED-` file with no `DONE-` file beside it, and handle them first.
- **Re-arm the watch BEFORE you open any owner dialog during a walk** (L-C-13). An open dialog
  holds the session; the watch lapsed under one and four lines (two `NEED-OWNER`, two defects)
  waited up to an hour.
- **One instruction to a running walker, then wait to see it acted on** (release D, L-D-28). A
  message to a running agent is read at its next tool round, not at once. Release D sent "no
  WALK-END"; the walker wrote WALK-END three seconds later, then read the message and voided it,
  while the main thread, seeing only the WALK-END, sent "WALK-END stands", the opposite, and a third
  message was needed. Before a second instruction on the same point, read the defects file for the
  walker's answer to the first (a CORRECTION, NEED or CHECKPOINT line). A reversal names the earlier
  message by its time and says it replaces it.
- **A done file is written only after an explicit check of what it reports** (L-C-12); in the
  inbox it is `DONE-<agent>-<id>.md` beside the request. A done
  file at the end of an `&&` chain through `tee` was written while the write it logged had failed
  (HTTP 403), and the walker briefly saw a false done. Run the step, read its result back (the
  status code, the stored value), test that read, and only then write the done file, as its own
  command.
- **A helper started inside a watch holds a single-instance lock and dies with its watch**
  (L-C-20). Stopping a Monitor did not stop the loop it launched, so eleven copies raced on the
  handshake files and one deleted a fresh go file. Give such a helper a pid file it checks with
  `kill -0` before starting, kill it when its watch is replaced, and list processes naming its
  script before every re-arm.
- **Stop the watch pipes this session started, before each re-arm and at the walk's FINAL end**
  (release C, L-C-24). Stopping or expiring a Monitor ends the watch, not the processes of its pipe:
  at the end of release C's walk 34 `tail -F` processes on the defects file were still running, one
  per re-arm. Before each re-arm, stop the `tail` and `grep` of the watch this session armed last.
  The FINAL end is after the last failed-row re-walk passes, not `## WALK PASS 1 COMPLETE`: there,
  stop every watch pipe this session started, then LIST every other process whose command line names
  the walk folder (fleet-concurrency, "Sweep for orphans"). Stop a listed process only when the agent
  that owns it is finished or cut off, checked against the agent list (the L-C-05 sweep, section 7
  of the skill): two shells of an earlier walker part sat blocked on a script edit there. A process a
  running agent owns is left alone and named in the walk report. The walk is closed only when the
  list holds nothing but such named processes.
- **Keep the walk machine awake** until the walk's end marker (a sleeping machine looks like a
  stalled walk), and say so in the walk report. On Windows hold `ES_DISPLAY_REQUIRED` as well as
  `ES_SYSTEM_REQUIRED` (`SetThreadExecutionState(0x80000003)`, continuous) for the whole walk, and
  ask the owner to leave the lid open (release C, L-C-14): on a Modern Standby laptop the screen
  going off still entered standby, and the walk machine slept 6.5 hours mid-walk with only the
  system flag held.
- **The dry start and the ready check** are release-conductor section 5's (W1): `node
  walk-preflight.js --dry-start --config <config>`, then at the GO `--ready-check` for the hash the
  dialog quotes.
- **Start the stack reboot-safe** (W4; release E, L-E-40). `--dry-start`, `--ready-check` and
  `walk/keepawake-start.js` refuse while a Windows restart is pending (the `RebootRequired` key or a
  non-empty `PendingFileRenameOperations`, read only): finish the updates and restart before the
  walk, never into it, since a restart mid-walk kills the stack unstopped. `walk/start-stack.js`
  unsets every `MDB_MCP_CONNECTION_STRING*` itself (the session's MongoDB MCP address reached the
  launcher once and the billing sandbox refused the start); start the stack only through it. After
  an unclean stop (a restart, a stop that hung), run `node walk/sandbox-teardown.js --config
  <config>` first: it lists the earlier run's Stripe TEST objects and deletes nothing; read the
  list, then run it again with `--apply`, which deletes them and reads each back gone.
  `start-stack.js` runs the dry run itself and stops, starting nothing, while any remain.
- **Destructive presses are scoped and lists are kept whole first** (release D, L-D-67). Every
  remove, delete, disconnect or clear press in a walk script goes through `scopedPress(view, o)`
  (`walk/destructive.js`, from `lib.mts`), and `walk/press-audit.js` refuses a script line pressing
  one outside it. Before a leg changes a list, `node walk/list-snapshot.js --config <config> --group
  <id> --list <id> <label> [--items]` keeps the whole list (and its items) as exact EJSON in
  `<walk>/snapshots/`: release D's PDC-3 leg removed a second field from a QA list whose snapshot
  kept only a hash. Check both are in a walk brief that presses or changes anything (harness README
  sections "Destructive presses" and 5).
- **A restart at a setup point, or for a harness failure, is the only stack handshake left**
  (WALK-THEN-FIX removes the per-fix restarts and the two-walker handshake they needed). When a
  restart does need one, it runs through `walk/coordinator.js` (F744), which holds release C's
  harness notes in code: replay the real defects file first with
  `node walk/coordinator.js --walk-dir <walk> --dry-run --replay <walk>/walk-defects.md` (L-C-18);
  a second copy exits at once (L-C-20); it acts on `NEED-STACK-STOP`, `PAUSED-<walker>` and
  `STACK-UP` lines that each carry an ISO UTC time, and stops, naming the line in
  `coordinator.stopped`, on one without a time or one written above lines already read. Each way
  back is in the harness README section 4 (add the time in place; move a misplaced new line to the
  end; undo an edit of an old line byte for byte, never move it); a reset deletes
  `coordinator.state.json`. Never write the resume file by hand after a dialog (L-C-09).
