# Slots: the count, the cap and the slot check

The detail behind `release-conductor` section 2, which keeps the count line and the four rules a
dispatch most often breaks. Each rule is a release B, C or D slip; the lesson id names it in that
release's `progress.md` Lessons table.

Contents, in order: Counting; Caps that change; A slot and its piece; The slot check (P-release-focus);
Is it progressing? Answer with pace; Side work, in order (P-idle-slots).

## Counting

**A resumed agent takes a slot** (release B, L-B-19). Sending a finished agent new work with
SendMessage restarts it, and it counts toward the cap exactly like a new dispatch. Count running
work, resumed agents included, before EVERY dispatch and EVERY resume, call by call: in a turn that
makes several calls, recount before each one, never once for the turn. Release B went one over the
cap twice that way (L-B-19, then L-B-25: two resumes in one turn beside three running agents).

**The count line comes from a fresh agent list read** (release C, L-C-07; release D, L-D-17). Before
each Agent call and each SendMessage that restarts a finished agent, call ListAgents (or read the
background task list) and copy the running names from it into
`running: <n> (<names>) / cap: <the live agent-cap as it stands now>`. Make the call only when n is
below the cap. A turn with three calls reads the list and writes the line three times. Release D
counted two dispatches in one turn from the main thread's memory, which had dropped the OnCall
builder dispatched two notifications earlier, and a third agent went out against a cap of 2.

**Recount after each stop, against the cap as it stands then** (L-C-15). Closing one of two walkers
dropped a conditional cap from 4 to 3, and a fourth agent went out in that turn, one over (stopped
at once, nothing written).

## Caps that change

**A lowered cap outranks slot-stays-with-piece** (release D, L-D-16). When an owner lowers the cap,
"wait for the running ones to finish" means no refill of any kind above the new cap: a finished
agent's slot is not handed to its own piece's review or fix. The lowered cap governs every dispatch
and resume from the moment it is given; the piece's next step waits for a slot under the new cap.
On AGENT-CAP-2-AGAIN the main thread refilled the third slot twice that way, and the owner had to
say so.

**A conditional cap ends when its condition ends, not at a later marker** (release D, L-D-27,
AGENT-CAP-2-D-WALKFIX). WALK-SPLIT-2's 3 held "while the release D walk runs two walkers"; both had
finished their lanes, a resumed session read the cap as 3 because no end marker existed, ran 3,
then asked for a 4th on that base, and 4 ran until the owner asked why. On every resume, and before
the first dispatch of a session, test each conditional cap's condition against what is running
(the agent list, the walk's files); when it no longer holds, use the base cap and say so in the
count line. A question offering more slots names the base cap it adds to ("3, which is the base 2
plus one").

**A slot granted for a named purpose is used only for that purpose** (release D, L-D-26,
WALKERS-ONLY). When the owners raise the cap "for two walkers plus the planner", the count line
names that purpose (`/ slot 3: the planner`), and any other dispatch into that slot is asked first,
in the same turn, with what waits if the answer is no. Release D gave the planner's slot to a
harness coder without asking, and the owner ruled WALKERS-ONLY.

**Over the cap by a slip: stop one agent, do not leave it running** (owner amendment to P-cap,
2026-11-19: "ok so lets stop an agent dont just leace it running"). Stop the agent whose stop loses
the least (one that has written nothing yet, or a read whose output is already saved), never a
release engineer mid-deploy, and re-dispatch its work when a slot frees. This is the only stop the
cap allows; it corrects a slip and never makes room for new work (the slot check, item 4).

## A slot and its piece

**A slot stays with its piece until that piece is approved** (owner, 2026-11-18, L-B-21). The
builder, then its reviewer, then the same builder for the findings, then the re-review, until PASS,
one after another in that one slot; only then does the slot take new work. The walk takes the next
slot an approved piece frees, and does not wait for the other pieces.

**A held slot keeps working on its piece** (release D, L-D-30). A plan waiting on more input folds
what has already landed now, by resume, and leaves only the tail for the final fold: release D held
a slot idle for the walk's end marker with D-77, D-78 and two plan notes already foldable, until the
owner asked "whats the plan waiting on why arent we running that?". "Complete before review"
(L-D-29, section 3 and `references/dispatch.md`) gates the review, never the writing.

**Zero running is never a resting state** (release D, L-D-35). When every agent has stopped, the
main thread dispatches the next ready step in the same turn. On 2026-12-02 both re-walkers stopped
with their reports in hand and nothing ran for about 7.5 hours while a walker's stock hold lapsed.
A turn that ends with 0 running while the release path has a ready step is a slip; if every step
waits on an owner, the turn ends with the GO question asked (item 2 below), not with silence.

## The slot check (P-release-focus)

In the session of the owner who runs the current release (the live value `release` names who). A
slot held by an unapproved piece (above) is not free; the check decides only a slot no piece holds.
Before any dispatch that is not on the release's path:

1. **Is a step on the release path ready with no running agent on it?** A step is a build, a
   review, a fix, a walk, a release step, or a precondition of one. If yes, that step takes this
   slot, and the side work waits.
2. **Does every path step wait on an owner?** Then ask that owner for the GO now (section 4 of the
   skill), in the same turn. While you wait, a free slot may take side work: no slot is held empty
   for the path. The moment a path step can start, it takes the next free slot.
3. **Does a path step wait on another running agent** (the live walk that follows a release
   engineer's ship, say)? Hold no slot for it either: it takes that agent's slot when the agent
   finishes, and the free slot runs post-release work now.
4. **Never stop a running agent to make room** for new work (P-cap); the one stop is the slip
   correction above.
5. **The one exception to items 2 and 3: while a walk runs, one slot is held for its fixes**
   (release B, L-B-22). A walk's fix has to start while the walker is still running, and item 4
   means no running agent can make room: on release B the last free slot went to a post-release
   coder minutes before the walk's first finds, and their builder waited for a slot. From the walk's
   start to its end marker, the next slot that frees is held for the walk's fix loop, never given to
   side work; side work takes only the slots beyond it.

## Is it progressing? Answer with pace

A running agent whose files keep changing can still be losing much of its time (post-release D and E,
2026-12-24). The site engine's builder ran 7.2 hours and filled its context 69 times. Stopping to
summarise took about 3 of those hours, and 41 minutes of its worst one. Justin asked twice; the first
answer gave a fresh file change and fewer failing tests, but no pace. The portal's builder lost 49
minutes in 11.4 hours the same way, unseen. Count minutes, not refills: the walker beside them filled
up 17 times in 3.9 hours and lost only 4 minutes.

1. **Measure pace:** the items finished and left on its list, and the minutes lost in the last hour.
   Each refill is a row with the subtype `compact_boundary` in the agent's transcript, the file
   `subagents/agent-<id>.jsonl` of the session's transcript folder (Claude Code keeps it at
   `projects/<working folder>/<session id>`, under its own home folder, on every system). Its cost is
   `compactMetadata.durationMs`, or the gap to the row before it when that is missing. In Bash, for
   every agent that wrote in the last 15 minutes:

   ```bash
   node -e 'const fs=require("fs"),h=Date.now()-36e5;for(const f of process.argv.slice(1)){let n=0,ms=0;for(const l of fs.readFileSync(f,"utf8").split("\n")){if(!l.includes("compact_boundary"))continue;let r;try{r=JSON.parse(l)}catch{continue}if(r.subtype==="compact_boundary"&&Date.parse(r.timestamp)>h){n++;ms+=(r.compactMetadata||{}).durationMs||0}}if(Date.now()-fs.statSync(f).mtimeMs<9e5)console.log(f.slice(-23,-6),n,"refills,",(ms/6e4).toFixed(1),"min lost in the last hour")}' "<transcript folder>"/subagents/agent-*.jsonl
   ```
2. **Watch it from the first dispatch,** beside the inbox watch: every few minutes, for every running
   agent. Do not wait for an owner to ask.
3. **Slow is 8 minutes lost in the last hour.** With more than about an hour of rows left, ask for a
   handoff note, let the agent end, and start a fresh run in the same slot on a short closed list
   (`dispatch.md`, "Shape and size"). With less, let it finish. Give the note 10 minutes, and have it
   first commit or list what is uncommitted: the engine's builder held 19 such files.

## Side work, in order (P-idle-slots)

The current release's post-release list, then research and planning for the next release. **Help
and marketing drafting is release work, not after-work** (HELP-MKT-IN-PLAN): each page row takes a
free slot DURING the release, and only its publish waits for the deploy; the steps are
`references/help-and-marketing.md`. A repo already in flight runs to approval before any new repo
starts (P-finish-repo). In the other owner's session, work only the rows that owner claimed in the
sheet's Assigned to column (P-sheet); never staff the release path unprompted.
