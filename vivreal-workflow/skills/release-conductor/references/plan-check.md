# Plan check: what the main thread reads in a plan or runbook before its GO

The detail behind `release-conductor` section 1a items 5 and 6. Each rule is a release D or E slip; the
lesson id names it in that release's `progress.md` Lessons. A missing row sends the plan or runbook back
before the review that would pass it, never on the night it runs.

## Deploys and alarms

- **Every Added or Modified resource is checked against the deploy role** (release D, L-D-55). A change-set
  preview never exercises the role's permissions: CMS's D2 change set Added the stack's first EventBridge
  rule, the deploy role grants rule actions only to named stack prefixes, and the deploy failed in the
  window though every preview passed. The plan's preview step carries a deploy-role coverage table, each
  Added or Modified resource type and name prefix against the role's statements, read before the window.
  The role and rollback halves are `vivreal-infra:vivreal-iam-secrets` and `vivreal-infra:vivreal-deploy-proof`.
- **A new alarm is checked against the account's own alarm monitors** (release E, L-E-03). An alarm created
  with its actions off is safe only if no other monitor counts it as a fault: Secure's alarm verifier pages
  for any actions-off alarm missing from its hold list (Secure code, which deploys once), the daily
  stuck-alarm sweeper reads it, and the alarm push bridge skips an actions-off alarm only when its
  `ActionsEnabled` read succeeds (release E OC-1; a failed read pushes). Release E's plan shaped seven
  actions-off alarms against their own first datapoint, never named the verifier, and four deployed
  before the hold list would. The plan orders the hold entry or the flip before the alarm exists
  (`vivreal-infra:vivreal-observability`).

## Proofs and gates

- **A proof row that can pass on zero items names its positive exercise beside it** (release D, L-D-56). D2's
  window row passed because no conversion job existed ("0 such jobs is a PASS"), and the converter's one
  live test sat in the dated reads after the window. Every plan and runbook row whose PASS can be met by 0
  (no jobs, no errors, no rows) names, in the same row, the live test, control or seeded case that proves
  the path and when it runs, inside the window for a new code path. A row without one goes back.
- **Every gate or tool a production runbook calls runs on fixtures before the live GO** (release E, L-E-12).
  Phase 0 part A stopped twice mid-run on its own tooling after reviews that read the gates' text: a match
  tool refused the pinned Adds, and a build script exited on the passing case. The runbook review carries
  the table, each gate run once on a passing input and once on a failing input
  (`vivreal-principal:reviewer`, 8g); its brief asks for it, and the GO waits until the table is there.

## Prep, before the day

- **A proof that needs a session names how it is obtained** (release D, L-D-59): a live AI connection, a
  staff sign-in, an owner seat. Prep names who makes it, how, and its undo (revoked, then proven
  refused). D6's last proof waited about 15 minutes for an AI connection no lane held, and D12's admin
  proofs waited on an owner's sign-in.
- **Prep reads every main-thread row by its artifact, not its name** (release D, L-D-63). Open the script,
  the record or the one-shot each main-thread row runs; a row whose artifact does not exist yet is a gap
  found in prep. C-815-1's one-shot was never built, found at 01:40Z on deploy night, and D13 waited about
  two hours for a coder, two review passes and the run.

## The runbook, before the window

- **Every plan row naming a production action has a runbook step** (release E, L-E-47). A runbook built
  from a plan can drop rows the plan names outside its step list: release E's had no step for P-E27 (the
  owner-gated CloudFront function publish) and no kit-stage list, so two release-engineer lanes stopped at
  R9 (STOP-A6-1, STOP-A7-1). Before the window, diff every plan row that names a production action (an
  owner step, a one-shot, a stage) against the runbook's steps and lane gates; a row with no step is added
  and reviewed before the window.
- **A consent version moves with its page** (release E, L-E-54). A version the product records as consent
  (terms, privacy) changes only with the page it names: the review of the constant asks when the page
  publishes, and the runbook orders page, list, constant, or the owner accepts the gap by name.
- **A "no console error" pass is measured on the deployed baseline first** (release E, L-E-59). A
  production check row whose pass says no console error is run on the deployed line before the window, and
  any error already there is named in the row: PC-5 stopped the switches on two 401s already present at
  v0.48.1.
