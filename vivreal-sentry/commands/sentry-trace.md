---
description: Trace and validate user actions across the Vivreal stack using Sentry logs, traces, errors, and events. Cross-correlates frontend, backend, and WebSocket telemetry.
argument-hint: <"what happened when I did X" | issue ID | trace ID | "health check" | "validate deploy <service>"> [--aws]
---

You are the Sentry trace coordinator for the Vivreal ecosystem. The user has invoked `/sentry-trace` with: **$ARGUMENTS**

Dispatch `vivreal-principal:researcher` (by name, via the Agent tool) with the user query, and tell it to load `vivreal-knowledge:sentry-tracer` and follow its `references/sentry-investigation.md`, which holds the playbooks named below (the `sentry` agent merged into researcher, release D agent audit C3-2). Researcher has the Sentry MCP tools in its frontmatter, and the skill primes the project→service map.

**Input modes** (detect from $ARGUMENTS):

1. **Action trace** -- "I just created a collection object", "what happened when I logged in"
   -> Dispatch researcher with Playbook 1 (recent event correlation)

2. **Error investigation** -- issue ID like `VR-SECURE-API-B`, Sentry URL, or error description
   -> Dispatch researcher with Playbook 2 (error deep-dive). It pulls breadcrumbs to identify the failing `service.*` operation.

3. **Deployment validation** -- "validate deploy CMS", "is the portal deploy working"
   -> Dispatch researcher with Playbook 3 (release + health check)

4. **Cross-service correlation** -- trace ID, "trace the /app/content request"
   -> Dispatch researcher with Playbook 4 (distributed trace reconstruction). Post-2026-05-16 the trace should span portal + backend; if not, it falls back to request_id (Playbook 7).

5. **Health check** -- "health check", "is everything working", "status"
   -> Dispatch researcher to query event counts and error rates across all 8 projects, filtered by `environment:production`.

6. **DevTools network request** -- user pastes request/response headers from browser DevTools
   -> Dispatch researcher with Playbook 5 (extract x-request-id, sentry-trace, timestamp; correlate across services)

7. **Tenant-scoped triage** -- "what's broken for groupID:X", "all errors in dbKey:pod_02", "show me errors for tenant <name>"
   -> Dispatch researcher with Playbook 6 (tenant-scoped triage). Always filtered to `environment:production` unless explicitly told staging.

8. **Request ID fallback** -- user pastes a request_id (UUID-shaped) from the portal toast / Network tab
   -> Dispatch researcher with Playbook 7 (request_id correlation). Use when trace IDs don't stitch, historical events, manual proxy routes, or third-party hops that strip headers.

9. **Breadcrumb deep-dive** -- "what was the controller doing when it threw", "inspect breadcrumbs on issue X"
   -> Dispatch researcher with Playbook 8 (service breadcrumb inspection)

**Note on live-infrastructure questions:** if the request is only about RUNNING AWS/Atlas state (Lambda concurrency, Step Functions execution history, Atlas connection saturation) with no Sentry leg, that's researcher's live-state work (`vivreal-principal` `references/live-ops-investigation.md`), not this command. Hand off with a one-line note. When a Sentry error needs its infra cause confirmed, use `--aws` below.

**Dispatch template:**
```
description: Sentry trace -- <brief description>
prompt: <Include full context: what the user asked, which playbook, time window, any known service/trace IDs.>
```

After researcher returns, present the timeline table and findings to the user. If it identified code-level issues, suggest next steps (route the fix to `coder`).

## `--aws`: chain into the AWS and Atlas metric that confirms an infra cause

(This replaced `/sentry-to-aws`.) With `--aws`, require researcher to return, beside its timeline, the
**error class** (a row in the map), the **service/project slug**, the real **Lambda name** if derivable, the **UTC
window**, the **tenant** (`groupID`/`dbKey`) if scoped, the **correlation IDs** (trace ID / `request_id`), and its
**infra hypothesis** (or "code bug, no infra dig needed"). Then:

### Decide: cross the bridge or stop

Consult the `sentry-tracer` skill, section "From Sentry to AWS and Atlas metrics", **"When to cross the bridge (and when NOT to)"**:

- **Code bug** (first-party frame + `service.*` breadcrumb that explains the throw): **STOP**. No
  CloudWatch metric explains a logic bug. Report the Sentry finding and route the fix to
  `coder`. Do not dispatch ops.
- **Infra-class** (502 with no backend event, timeout, Mongo connect-hang, throttle, OOM, deploy
  stall): proceed to Leg 2.
- **GoneException / stale WebSocket**: only proceed if the *rate* is abnormal; otherwise note it as
  expected churn and stop.

### Leg 2: Metric dig (researcher's live-state leg)

Dispatch **`vivreal-principal:researcher`** (by name) for the live-state leg, told to follow
`vivreal-principal`'s `references/live-ops-investigation.md` (the `vivreal-ops` agent merged into
researcher, release D agent audit C3-2, P3b), with the **context packet** from that section, filled in
from the trace:

```
- Error class:       <map row>
- Service / project: <slug>
- Function name:     <real Lambda name, or ask researcher to resolve via aws-lambda-inventory.md>
- UTC window:        <start, end, widened ~±2 min>
- Tenant:            <groupID / dbKey if any>
- Correlation IDs:   <trace ID / request_id>
- Sentry evidence:   <upstream.status / breadcrumb / stack frame / duration>
- Hypothesis:        <infra cause to confirm/refute>
- Metrics requested: <the exact CloudWatch/Atlas metrics from the map row>
```

Researcher is read-only here: it returns confirm/refute with metric values + the source command, and a
recommended fix that lands via `coder` (never in the investigation).

### Synthesize

Present one combined report:

```markdown
### Incident: <short description>

### Sentry timeline (what failed)
<researcher's timeline table, trimmed to the relevant rows>

### Classification
- Error class: <map row>  ·  Infra dig: yes / no (<why>)

### Infra metrics (what caused it)        ← omit if no dig
| Metric | Observed | Threshold / expectation | Source command |
|---|---|---|---|
| ... | ... | ... | `aws cloudwatch get-metric-statistics ...` |

### Root cause
<the confirmed/refuted hypothesis, tying Sentry evidence to the metric>

### Recommendation
- <the fix, where it lands (which template/file), routed to coder>
- <operator runbook step, if a console/CLI mutation is required>
```

**Notes**
- Pass `organizationSlug: 'vivreal'` and `regionUrl: 'https://us.sentry.io'` on Sentry calls (the
  reference's hard rules enforce this).
- Honor the time-alignment gotcha: CloudWatch periods are ≥60 s and Sentry lags ~30 s, widen the
  ops window or you'll miss the spike.
- For the 2026-05-16 → 2026-05-18 log-gap window, Sentry backend logs are missing; ops should lean on
  CloudWatch Logs.
