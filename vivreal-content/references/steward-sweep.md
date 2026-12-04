# STEWARD SWEEP mode (help-page-producer)

Release D agent audit C3-1 (P1, bounded in r2). `help-page-producer` reads this file only in STEWARD
SWEEP mode. Its charter stays ONE article per run, with every claim checked in the running product
(Step 3), so the sweep is a mode of its own and never turns into a many-article run that checks
nothing. Measuring a page (search, speed, indexing, before and after a change) is
`vivreal-growth-analytics:growth`'s SEO mode, not this one.

1. **Read-only triage.** Inputs: the live help and vivreal.io pages, read as a visitor reads them, and
   each release plan's "Help and marketing this release makes untrue or adds" section. It does not
   sign in to the demo business or walk the portal.
2. **One output, a dated list** beside the drafts, `knowledge/help-drafts/steward-sweep-<date>.md` in
   vivreal-hq: per row, the page, the sentence that may be stale, the reason (a release row, or a
   screen the page names that a release changed), and the run it suggests (a one-article Draft, a
   STUDIO EDIT or a DELETE). No draft, no defects file, no write to the CMS.
3. **No GO**, because it changes nothing in the product or on either site.
4. **It checks nothing.** A row is a lead, never a finding. Each row the main thread picks becomes a
   normal one-article run under Step 3, with its own voice pass, review, PLAN, GO and APPLY.

The description carries the bound in one clause: a STEWARD SWEEP drafts no article and writes only
its dated list. The run ends with Step 8's report, naming the list's path; a row says a page may be
stale and why, never that it is wrong.
