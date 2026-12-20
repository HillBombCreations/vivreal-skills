# Runbook rows a release plan writes (release E)

The planner's half of these rows. The main thread's plan check reads the plan for the rest before its
GO (`vivreal-workflow:release-conductor`, `references/plan-check.md`: zero-item passes with their
positive exercise, the gate fixture table, session prep, an artifact per main-thread row, a runbook
step per production-action row, consent version order, the console baseline); write the plan so each
of those holds, since the plan review FAILs one that is missing.

## Gates and waits

- **Only a deploy's landed proof gates the next step** (release E, L-E-38; P-one-promote; owners
  CHECKS-BESIDE-NOT-GATING and TARGETED-READS, 2026-12-17). Landed proof is the stack at a terminal
  success, the running code read back as the new one, and health answering. Every watch, sweep-line
  read, timed alarm read, soak or first-datapoint read runs beside the next step and is recorded when
  it lands, unless a later step consumes that read; a beside-read that fails is a STOP for the next
  step touching that repo or stack. Name what each wait in the plan protects: a wait that only avoids
  a page is not a gate unless the owners ask. Release E chained three steps to the alarm verifier's
  6-hourly sweep lines, which put the hosting window's T0 about 20 h out however many lanes ran.
- **A step verifies by a targeted read of exactly what it touched**: its alarms by name
  (`aws cloudwatch describe-alarms --alarm-names ...`), its stack, its own event in its own log group
  and time range, the record by id. Never by waiting for a generic sweep; a blanket sweep only where
  the question really is "anything, anywhere".

## Settings and reads

- **A setting the code reads with a built-in fallback gets a read-back row** (release E, L-E-56).
  Main's terms-versions SSM parameter was missing for weeks with no alarm, because the code fell back
  to its built-in value. A plan that names a one-shot to create such a setting carries a deploy-proof
  row that reads the setting itself by name, never only the code's answer, which the fallback makes
  look right (`vivreal-workflow:ops-one-shot`).
- **A read named for a QA business uses one inside the audience the read checks** (release E,
  L-E-61). F1's "active deal read for QA scratch-2" could not run: scratch-2 is on Pro and the deal
  shows only to Free and Basic. The row names an existing QA business (P-no-new-qa-users) and the
  property that puts it in the audience (tier, flag, region), read when the plan is written.
