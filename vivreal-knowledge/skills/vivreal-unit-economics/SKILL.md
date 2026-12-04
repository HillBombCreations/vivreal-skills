---
name: vivreal-unit-economics
description: 'Use when reasoning about Vivreal''s COST, MARGIN, PRICING, or UNIT ECONOMICS: gross margin per customer, the cost stack (AWS, MongoDB Atlas, AI), overage revenue, infra cost at scale, runway, or whether a change dents the margin floor. Teaches where the real numbers live: tier-quotas pricing, the AWS bill as a decomposition (tax plus an untaxed Registrar pass-through), Atlas by cluster rung, overage checked against unit cost, the monthly refresh, offer and migration pricing, and that DB tier tracks PEAK CONCURRENCY. Customer inference is RETIRED as a cost axis. Triggers on: unit economics, gross margin, pricing, overage, spending cap, AWS bill, Cost Explorer, Amplify build minutes, Amazon Registrar, Atlas cost, M10/M20/M30, CloudWatch cost, custom metrics, CloudFront SaaS Manager, build quota, page requests, break-even, offer margin, migration price, cheap versus correct, AI quota, runway, margin floor, scale ladder, peak concurrency. Grounds `finance-auditor`; GTM and funnel economics belong to `growth`.'
---

Last synced: 2026-12-04. **A stamp only means anything if every hand-patch moves it.** This one
sat at 2026-07-30 while facts were edited in underneath it, so it stopped meaning "everything
before this date, nothing after" and became decoration. Bump it whenever you touch a fact here,
or delete the line rather than leaving a date nobody can rely on.

# Vivreal Unit Economics: cost, margin & pricing model

The internal cost/margin/profitability model for Vivreal. This is the source-of-truth digest for any margin or pricing reasoning, and the grounding for the **`finance-auditor`** agent. Lean body; the bill-reading method, the margin model and the AI-optimization detail live in `references/cost-model.md`.

> **Sources of truth, and the order to trust them in.** Pricing and quota constants:
> `@hillbombcreations/tier-quotas` `src/tierQuotas.ts`, which is authoritative and which also
> holds the Stripe price ids. Live customer mix and counts: query `Vivreal.groups`. Live Atlas
> headroom: `db.adminCommand({serverStatus: 1})`, which is permitted on M10 (and was on M0) and
> returns `connections.current` and `connections.available` directly. Infrastructure spend: the
> AWS bill and the MongoDB invoice, which are two separate bills. **Everything below is
> reasoning and method. Where a number is pinnable, this file points at the pin rather than
> copying it, because a copy is wrong in two places at once the moment it moves.**
>
> **This repository is PUBLIC, so it carries the method and no figures.** The margin floor and
> the live figures are in the private vivreal-hq repo at `docs/finance/unit-economics.md`. That
> file is where the measured bill, the fixed infra cost, the
> blended revenue and the scale ladder live; update them there, never here. Read it at
> `origin/main` in the kept hq worktree (shared-standards, "Path resolution"). **Refresh it
> monthly from the real bill** (method: `references/cost-model.md`, "The monthly refresh"): a
> figures file still carrying an old month, or an Atlas budget where an invoice line belongs, is
> the first thing an audit says.

## Pricing & blended revenue

**Prices, tier names and AI allowances are NOT written down here, deliberately.** They live in
`TIER_DISPLAY` and `TIER_QUOTAS` in `Vivreal-Tier-Quotas` `src/tierQuotas.ts`, which is the
pricing-constant source of truth including the Stripe price ids. Read them there before quoting
a single figure to anyone, internally or in copy.

**Count paying customers by `stripeSubscriptionID`, never by `tier`.** Several paid-tier groups are comped by hand and pay nothing (the measured count is in the private figures file), so MRR, ARPU and margin computed from the tier distribution report revenue that does not exist.

Three specific traps this table used to walk into:

1. **A tier has been retired and folded into another.** Reasoning about margin per tier from a
   remembered ladder now models a plan nobody can buy.
2. **The AI action allowance moved by an order of magnitude, then again, and then to zero.**
   The historical tail risk this file existed to track was a maxed-out AI quota on the top plan.
   That exposure is now closed by construction: `agentActions` is `0` on every tier, retired
   2026-09-18 as an owner decision to stop paying for customer inference. **There is no AI quota
   to model, raise, or trade off.** A question premised on one has no valid answer, and saying so
   is the correct response.
3. **A price in a doc and a price in Stripe are two different facts.** The package holds the
   Stripe price ids; the live prices are what those ids resolve to. A pricing page that
   disagrees with either is a third, separately wrong, copy.

- The blended figure and the tier mix are estimates that move with the customer base. **Recompute the mix from `Vivreal.groups` before using it in an argument**, and take the prices from the package. Annual plans exist as real Stripe prices in `TIER_DISPLAY`.
- **AI capability flags.** AI was gated in two dimensions. The metered `agentActions` quota is now `0` everywhere, so what remains live is the binary capability flags. `TIER_FLAGS` in `src/tierQuotas.ts` carries `aiSiteEditing` and `aiComponentGen`. **Read which tier gets which from the file.** Helpers mirror `canHidePoweredBy`, plus `lowestTierWithFlag()` so consumers derive the required tier rather than hardcoding one. `ENFORCEMENT_MANIFEST` entries are mandatory: it is a total Record over the flags, so omitting one fails the build and the tests. **A manifest row is only true if the path the product actually calls runs the gate**, so check the caller before believing a row.
- **Gross margin improves with scale** because fixed infra amortizes, but never quote a blended margin without re-deriving it per tier against the floor (the floor and the last margin check are in the private figures file). Per-site rebuilds (Amplify build minutes) are the largest per-customer cost, so a cheap tier with frequent rebuilds is where the floor breaks first. Payment processing is the other per-customer cost that matters. Model inference is no longer a per-customer cost at all.

## The cost stack (three bills, two off the AWS invoice)

1. **AWS is a DECOMPOSITION, not a constant, and it is NOT flat.** Read it from Cost Explorer
   (`UnblendedCost`, the prod payer account), one closed month at a time. It has grown several
   times over across 2026, so any answer built on a remembered flat monthly figure is wrong.
   Model it as:

   ```
   monthly_bill = usage * (1 + tax_rate) + domain_registrations
   ```

   - **Tax applies to USAGE, and only to usage.** The rate has been one of the steadiest numbers
     in the whole model month over month, so treat a rate that appears to have moved as a
     composition error first.
   - **Amazon Registrar is a SEPARATE, UNTAXED record type.** It is a domain pass-through, so it
     belongs against domain revenue, not against infrastructure. It is also exactly what makes
     the rate look like it moved when it has not: tax divided by the WHOLE bill drops in any
     month with domain registrations, while tax divided by usage stays put. **Group by
     `RECORD_TYPE` before reasoning about the rate at all.**
   - **Read the line order from each closed month; it moves.** Since 2026-11 **CloudWatch** is
     the largest AWS line (metric alarms and custom metrics, not logs), ahead of Amplify. A
     per-site or per-business custom metric is a cost curve that grows with the fleet, so the
     cheapest tracking reads what AWS publishes free and data already stored, not a new metric
     or alarm (`references/cost-model.md`, "CloudWatch").
   - **Amplify is builds, compute and data out.** Builds are billed per minute, so that part
     tracks **DEPLOYS**, not customer count and not traffic; a redeploy sweep across customer
     sites is a real and immediate bill. Compute and data out track page traffic.
   - Also present: **WAF** (three web ACLs that predate the owners' rule; the rule is "no ADDED
     WAF cost", not "no WAF"), **Secrets Manager** (per secret per month). **WorkMail is
     FALLING**.
   - **Lambda is still free-tier absorbed** and **Bedrock is still absent**, which keeps
     confirming AI is the direct Anthropic API, not Bedrock.

   The Atlas tier step does not change this line: Atlas is a different bill entirely (below).
   The measured monthly series, by record type and by service, is in the private figures file.
2. **MongoDB Atlas, billed directly by MongoDB, NOT on the AWS bill.** This is a real lever and it tracks **PEAK CONCURRENCY, not signup count** (see below). Each cluster rung (free, M10, M20, M30) costs a step more; price a rung from the MongoDB invoice, not a remembered list price. One cluster holds all tenant DBs, you don't pay per database.
3. **Customer inference: RETIRED as a cost axis, 2026-09-18.** `agentActions` is `0` on every
   tier including enterprise, so no group can enter the agent loop and there is no per-customer
   Claude API spend. This was a deliberate owner decision to stop paying for customer inference,
   not a quota tuned down, and it removes the whole line from the cost stack rather than shrinking
   it. **Do not model it, and do not answer a question that presupposes an AI quota exists.**
   What survives is `mcpToolCalls`, which meters something else entirely: Vivreal's own Lambda and
   Mongo work. It is a HARD STOP with no overage rate, so treat it as a capacity bound, not
   revenue. Since MCP-ALL (owner 2026-11-17, live on the MCP server 2026-11-19) every plan carries
   an allowance, Free and Basic included, so the exposure is every business, not only the paid top
   plans. Verify both against `src/tierQuotas.ts` on the deployed line before quoting either.

### Overage billing: priced quota headroom

- **Read the rates from `OVERAGE_PRICING` in the tier-quotas package, and check each against its real unit cost.** API overage is margin positive. **CDN overage on customer site traffic is not, while sites are served by Amplify**: measured 2026-12-03, a GB of site traffic (Amplify compute plus data out) cost more than the CDN overage rate, so every overage GB lost money until the serverless origin. Site page REQUESTS are never metered at all (page bytes are, from each site's Amplify app), so a busy site on a cheap plan can fall below the floor with no overage firing. Agent actions have no overage rate: there is no `OVERAGE_RATES.agentActions`, so over quota is an unpriced hard stop, never billed and never a cost to model (tier-quotas `src/tierQuotas.ts`, the `agentActions` and `mcpToolCalls` notes). The eligible-tier list is in the package too, and it changed when a tier was retired.
- New paid subs **auto-enroll** with the tier default spending cap, which is set at roughly twice the base price. Free and the top plan are excluded. **Read `DEFAULT_SPENDING_CAP` for the numbers.** The cap bounds the worst-case bill on the priced axes only. No AI axis is priced, so what bounds AI cost is the quota itself, an unpriced hard stop.
- **Extra usage is billed by closed calendar month, yearly plans included** (release B, VR_Secure_API v2.31.0, live 2026-11-17). Before it, a yearly plan's month was capped against the whole year's price, which trimmed every yearly cent of overage to zero (F214): yearly overage was revenue the model never collected. Now each month is capped at the monthly spending limit less the plan's monthly-equivalent price (`capBaseCents`), a monthly plan's month rides its next plan bill, and a yearly plan's month gets its own bill and a notice email. For the model: yearly customers now produce overage revenue each month they exceed, and the cap still bounds the worst case. Mechanism: `vivreal-knowledge:vivreal-secure-api-knowledge`, Billing specifics.
- **Open design call** (flagged in the package docstring): defaults enable per-bucket AND total caps, the owner must pick one primary before prod.
- **The free first-year domain bundle is a COST item, not revenue**: a bounded, capped acquisition cost on an annual contract, once per group. Read the cap and the eligible plans from the package.

## The non-obvious rule: DB tier tracks PEAK CONCURRENCY, not signups

The Atlas cost lever is driven by **simultaneous in-flight backend requests**, not how many customers exist. Each warm Lambda container holds ~6-15 Mongo connections, so the connection cap converts into a ceiling on concurrent requests:

- **The cluster has a per-node connection cap and a connection-creation rate limit** (M10 since 2026-10-17; read `ConnectionsCap`, and see `vivreal-infra:vivreal-atlas-topology`). Read the live headroom with `serverStatus` before reasoning about it; do not quote a remembered ceiling. The conversion that matters: each warm Lambda container holds a handful of Mongo connections, so the cap becomes a ceiling on concurrent in-flight requests, and a rule of thumb of about three connections per concurrent user is close enough for planning.
- **Each Atlas tier step raises the cap by roughly a factor of three.** Read the current tier and its cap from the Atlas console or `serverStatus`, and price the step from the MongoDB invoice, which does not appear on the AWS bill.
- Daily spikes from the public Client API already pushed against the old 500-connection M0 cap, which is why the cluster moved to M10 on 2026-10-17 despite light total volume. **Re-measure before citing a spike figure**: this one has been quoted three-times wrong in this repo before.
- **Implication for forecasting:** model the DB-tier step from a peak-concurrency projection, not a signup count. A traffic burst forces the upgrade long before raw customer count would.
- **The current tier is M10 (since 2026-10-17): 1,500 connections per node, 15 new connections per second per node, no data-transfer quota.** The M10 invoice figure is not yet recorded; read the MongoDB invoice before quoting a monthly cost, and do not model it from a list price. History: on M0 Free, in 2026-10 the limit that bit was BYTES, not connections (10 GB out per rolling 7 days, then about 90 KB/s); Flex was chosen 2026-10-14 and never switched to. Origin egress still scales with live sites times payload (CloudFront refreshes each continuously visited site about once a minute), so keep payloads slim. Mechanics: `vivreal-atlas-topology`.

## The scale ladder (how to build it)

The ladder itself, with its blended figure and per-rung MRR, is in the private figures file. The
method that produces it:

```
blended_ARPU = sum over paid tiers of (price from TIER_DISPLAY * share of PAYING groups on that tier)
MRR(rung)    = paying_customers(rung) * blended_ARPU
```

Count paying groups by `stripeSubscriptionID`, take the prices from the package, recompute the
mix from `Vivreal.groups`, and pair each rung with the Atlas tier its PEAK CONCURRENCY needs (not
its customer count).

**Fixed infra** is the sum of: AWS usage plus its tax for a CLOSED month, the Atlas line from the
MongoDB invoice (a budget from the hourly rate only until the first invoice is read), GitHub, and
any non-product domain renewals. Derive it from Cost Explorer `UnblendedCost` grouped by
`RECORD_TYPE` (method in `references/cost-model.md`). **Only quote a closed month.** A mid-month
read understates badly, and once made fixed infra look half its real size. Do not add WorkMail on
top of the AWS total, it is already inside it. Domains sold to customers are excluded on purpose,
being an untaxed pass-through against domain revenue. The current figure is in the private
figures file.

The margin-improves-with-scale conclusion survives, but the mechanism has changed and matters:
**Amplify build minutes scale with DEPLOY activity rather than with customer count** (read the
line order from each closed month). Fixed infra still amortizes, but a build-heavy month is a genuine
variable cost that a per-customer model will miss entirely.

## Site hosting cost (the scalable hosting work, priced 2026-12-03)

The finance auditor priced three hosting options in vivreal-hq
`docs/projects/scalable-site-hosting/pricing.md` (branch `docs/scalable-site-hosting`); the
method and the public facts carry over to any hosting question:

- **One Amplify app per site stops at about 190 sites** (the 200-app quota `L-1BED97F3`,
  adjustable but not guaranteed) and **25 new apps an hour** (`L-2FC3A2FA`, not raisable); 15
  concurrent build jobs set a fleet release's wall time. A build measured a median of about 3.1
  minutes, billed per build minute (`STANDARD_8GB`, AWS Price List `USE1-BuildDuration`, read
  2026-12-03).
- **CloudFront SaaS Manager** (verified on the CloudFront pay-as-you-go pricing page,
  2026-12-03): the first 10 tenants are free, tenants 11 to 200 share one flat monthly fee, and
  each tenant after 200 has a small monthly fee (the figures are in vivreal-hq `pricing.md`).
  The flat-rate CloudFront plans require a WAF web ACL and do not
  support multi-tenant distributions, so a multi-tenant design stays pay-as-you-go with no web ACL.
- **The hosting option moves margin by a few points; it does not decide the floor.** What
  decides it: how many paying customers the fixed infrastructure spreads over (read the count
  from the private figures file), unmetered page requests, and an overage rate below unit cost.
- **Cheap versus correct.** Option B (a pool of apps) was cheaper than option C (one multi-tenant
  distribution) until the serverless origin, yet C was chosen, because only C makes cost fall with
  scale and page traffic countable. Every saving is weighed against reliability, tenant isolation,
  security, tech debt and owner time, never on price alone.

## Pricing work: offers, plan prices, migrations

Methods in `references/cost-model.md` ("Checking an offer against the floor", "Pricing a
migration from real cost"). The split: the finance auditor gives the margin at each candidate
price, the floor price and the break-even count; `growth` judges price perception, competitors
and anchoring; the owners decide every price (PRICING-AND-MIGRATION-NEXT-RELEASE, 2026-12-04).

## Margin levers (when margin is under pressure, reach for these)

1. **Edge / API-Gateway caching**, cuts Client-API request volume → fewer Lambda containers → lower peak concurrency → defers the next Atlas tier step (the single biggest infra lever).
2. **Annual plans** improve cash collection, reduce per-transaction Stripe fees and reduce churn. They are live as real Stripe prices in `TIER_DISPLAY`; read the prices there. The free-domain bundle is the sweetener cost.
3. **Tier and cap review.** Spending caps are default on. With customer inference retired, the
   worst-case-AI-cost argument this lever existed for is gone; what remains is cap tuning on the
   quotas that are still metered, plus settling the per-bucket versus total cap design call.
   **Re-read the current quotas from the package before proposing a change to any of them.**
4. **Tracking from stored data, not new custom metrics.** CloudWatch is the largest AWS line,
   so a readiness or usage reading built from data already stored (Mongo counts, logs already
   written, free AWS metrics, Cost Explorer) beats a per-tenant custom metric or alarm.
5. **Prompt caching is shipped, and is now beside the point for unit economics.** It still
   matters for Vivreal's own internal agent spend, which is an operating cost rather than a
   per-customer one. It no longer defends a customer-facing margin.

## Read the reference for

- The **bill-reading method** by record type and by service, the parameterized per-customer margin model, and how to build the scale ladder → `references/cost-model.md` (the figures themselves are in the private vivreal-hq file named above).
- The **AI cost mechanics** (action = one tool call; agentic loop = N+1 model calls; the uncached vs cached vs Haiku-for-routine exposure table) → `references/cost-model.md`.
- The **monthly refresh**, **CloudWatch**, the **offer** and **migration** methods, and the **Price List API fallback** → `references/cost-model.md`.

## Boundary (do not confuse with growth)

This skill is **internal cost / margin / profitability**. It is NOT go-to-market. For funnel/conversion economics, churn (NRR/GRR), CAC, positioning, price perception and retention, use the `growth` agent (vivreal-growth-analytics), it owns the revenue-side levers; this skill owns the cost-side levers and the margin table a plan-price audit reads. While the private figures file shows fixed infrastructure larger than paying revenue, margin is a revenue question first. Companions: `vivreal-atlas-topology` (the connection-cap mechanics behind the Atlas tier lever), `vivreal-lambda` (reserved-concurrency, which bounds the peak-concurrency cost driver).
