---
description: Orchestrate the full bug fix workflow, research, plan, user approval, implement, strict review (3 passes, then a narrow fix and a fresh reviewer), document, PR. Dispatches vivreal-workflow's delivery-orchestrator agent in bug mode.
argument-hint: '<bug description, slug, "inbox #N" or a Sentry issue URL>'
---

Dispatch `vivreal-workflow:delivery-orchestrator` in the foreground with `--mode=bug` and the arguments: **$ARGUMENTS**
(the `coordinator` agent merged into delivery-orchestrator, release D agent audit C3-2, P5)

Relay its report and its `STATUS.md` path. The protocol (input detection, phases, approval loop, the 3-pass review cap,
escalation, PR mechanics) lives in the agent, not here.
