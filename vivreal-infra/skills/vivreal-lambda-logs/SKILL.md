---
name: vivreal-lambda-logs
description: 'Use when you need to READ or COUNT what a Vivreal Lambda (or an Amplify site''s compute) actually logged, to prove a hotfix is working, to find the error behind a 500, to check a scheduled job ran, or to answer "how many times did X happen". Teaches the method that does not return a false zero, listing the newest log streams and paging get-log-events to the end, counting with Logs Insights instead of filter-log-events, resolving the right log group, account and Lambda version, and the Windows shell traps that silently rewrite a log group path. Triggers on: CloudWatch logs, log stream, get-log-events, filter-log-events, Logs Insights, start-query, is it in the logs, prove from the logs, read the logs, hourly run logged, count errors, Lambda log group, REPORT line, false zero, recordsScanned, skipped query, INIT_START, cold start line, API Gateway access log, resourceId.'
---

# Reading Vivreal Lambda logs without a false zero

**This skill states method, not inventory.** It names no function, log group or count that a
command can produce. Resolve them live, and say when you did.

The log streams are the record of what production did. Sentry is not a substitute: its error
ingestion was quota-exhausted for most of late August to mid September 2026, and a handled 500 from
a serverless-Express backend returns to Lambda as a SUCCESSFUL invocation, so the Lambda `Errors`
metric never sees it either (see `vivreal-observability`). When the question is "did it happen",
read the stream.

## The trap this skill exists for

**`aws logs filter-log-events` returns zero for events that are plainly in the stream.** Recent
events are not yet indexed for the filter, so a window of the last few minutes comes back empty on a
stream that `get-log-events` shows immediately. A control over an older window DOES return hits, so
the pair reads as "the query works, the zero is real", and it is not. This produced a wrong
conclusion twice in one session.

It fails a second way. `filter-log-events` paginates, so `--query 'length(events)'` prints a count
PER PAGE that reads like a total, and `--max-items` truncates the measurement AND any control run
with the same flag, which defeats the usual positive-control fix: a 14 day count came back 0 where
Logs Insights found 250 over the same group and window.

**Rule: never use `filter-log-events` to decide whether something happened.** Read the streams to
see events, and use Logs Insights to count them.

## Step 0: the right log group, in the right account

1. **Resolve the physical function name from the stack**, never guess it. Use
   `aws cloudformation list-stack-resources --stack-name <stack>`; `describe-stack-resources` has
   been measured silently TRUNCATING a large stack's resource list, which turns into a false "no
   such function".
2. **Resolve the log group from the function**:
   `aws lambda get-function-configuration --function-name <fn> --query LoggingConfig.LogGroup`
   (the default is `/aws/lambda/<physical name>`). Amplify-hosted Templates sites log compute to
   `/aws/amplify/<appId>`, and an app with compute logging off has none at all.
3. **Check the account and region.** Most of the fleet is one account in `us-east-1`, but the
   campaigns SES account and at least one customer's Amplify app live elsewhere (separate AWS
   profiles). A zero from the wrong account is a fact about the account.
4. **Retention bounds the evidence.** Standard groups keep 30 days. Anything older is gone, so
   capture the lines you will cite into the report as you read them.
5. **`start-query` keeps only the LAST `--log-group-names` value.** Pass every group in one flag,
   space-separated, or the query silently reads one group.
6. **vivreal.io's traffic logs under its Amplify app, not under the custom domain,** and
   EventHandler's functions log under `/aws/lambda/vh-site-deployment-<name>`, never
   `vh-prod-<name>` (`vivreal-knowledge:vivreal-eventhandler-knowledge`). List the names first.

## Step 1: see the events (read the streams)

```bash
export MSYS_NO_PATHCONV=1   # Git Bash on Windows rewrites /aws/lambda/... into a Windows path
G=/aws/lambda/<physical-function-name>

# newest streams first
aws logs describe-log-streams --log-group-name "$G" \
  --order-by LastEventTime --descending --max-items 5 \
  --query 'logStreams[].[logStreamName,lastEventTimestamp]' --output text

# one stream, from the head, paging to the end
aws logs get-log-events --log-group-name "$G" --log-stream-name "<stream>" \
  --start-from-head --output json > page1.json
# repeat with --next-token <nextForwardToken> until the token comes back UNCHANGED.
```

What makes this reliable, and what breaks it:

- **Page until `nextForwardToken` repeats.** That repeat is the only end-of-stream signal. An EMPTY
  page in the middle of a stream is legal, so "no events on this page" does not mean "no more".
- **One stream is one execution environment, not one time window.** A busy function writes many
  streams at once. To cover a window, take every stream whose `lastEventTimestamp` is inside it,
  not just the newest one.
- **The stream name carries the code version that wrote it**, `YYYY/MM/DD/[<version>]<id>`.
  `[$LATEST]` versus a numbered version tells you which build produced a line, which is how a
  "this fix is live" claim is tied to a specific deployed version rather than to a timestamp.
- **`START` / `END` / `REPORT` lines bracket each invocation.** `REPORT` carries Duration, Max
  Memory Used and, on a cold start, Init Duration. A 502 whose REPORT looks healthy and whose
  handler logged success is usually a response-size failure, not a crash.
- **The backends log JSON through pino**, so the event name is a field (`event`, for example
  `social.scheduledSync.completed`) and the human message is `msg`. Search for the event name, not
  for a sentence that may be reworded.

## Step 2: count them (Logs Insights)

```bash
Q=$(aws logs start-query --log-group-name "$G" \
  --start-time <epoch-seconds> --end-time <epoch-seconds> \
  --query-string 'fields @timestamp, event, msg
    | filter event = "social.scheduledSync.completed"
    | stats count() by bin(1h)' --query queryId --output text)
aws logs get-query-results --query-id "$Q"   # poll until status is Complete
```

Insights aggregates server side and is not subject to client paging. Read the result BY TIME BIN,
not only as a total: a 30 day total can describe a period that has already ended. For the most
recent few minutes, confirm in the stream, since indexing lag is the failure that started all this.

## Step 3: earn the zero

A zero is only evidence when the same query can return a hit for something you know is there.

- Pick a control that is **in the same window and the same group**, such as the `REPORT` lines or a
  routine event the function always emits. A control over an older window cannot detect an indexing
  lag on a newer one.
- The control must not share the measurement's failure modes: not the same `--max-items`, not the
  same truncated page, not the same wrong account. Two checks that fail the same way are one check.
- Name the group, account, window and command in the report, so the next reader can re-run it.

### Logs Insights zeros that are not absences (measured 2026-11-16 and 2026-11-19)

- **A skipped query is not a scanned negative.** Read the `statistics` block of `get-query-results`,
  not only `results`. No rows with `recordsScanned: 0`, or with `estimatedRecordsSkipped` above 0,
  means Insights skipped the events instead of reading them, so the zero says nothing about them.
  In one session `filter @message like /literal/` and `filter strcontains(@message, "literal")` were
  both skipped this way over the same group and window, while the case-insensitive regex
  `filter @message =~ /(?i)literal/` scanned. **No `filter` form is safe** (release B, L-B-38): on
  2026-11-19 the `=~` form skipped too, 4,637 of about 10,500 records on one access log and
  178,273 on another group with two `=~` joined by `and`. AWS documents this skip as a field-index
  skip, and `like` as always scanning; it did not, so treat it as measured, not documented.
- **Every Logs Insights read records its `recordsScanned` and `estimatedRecordsSkipped`, and a read
  that skipped any records is re-run as a full scan before its verdict counts.** A full scan has no
  `filter` at all: `parse` the fields from `@message`, then count the condition inside `stats`, for
  example `parse @message /"event":"(?<e>[^"]+)"/ | stats count(*) as all, sum(e = "<event>") as hits`.
  It reads every record (0 skipped both times on 2026-11-19, with the same answers), and `all` is its
  own control that the window held records. The bare boolean inside `sum` counts, measured: on
  2026-11-19 a reply-size full scan's `sum(rid = "<resource id>")` returned 491, and the same form
  over its control window returned 845, with `sum(rid = "<resource id>" and len > 100000)` 50
  (vivreal-hq `docs/projects/next-release-B/sweep-live-checks-2026-11-19.md`, L-F325). Keep that
  form; a non-zero control in the same form is what shows it still counts. Write the positive control in the same form, and record
  both queries' statistics: a control in a different form can scan while the measurement skips.
- **`like` on a computed field matches nothing.** A filter on a field the same query built
  (`fields concat(a, b) as x` or `coalesce(...)` over fields a `parse` extracted; a plain `parse ...
  as x` field alone was not measured) returned zero on lines that held the text; only a planted line that had to match exposed it. Match on `@message` itself
  (the full-scan form above, or a `filter @message` form whose statistics show 0 skipped), and plant
  a line in each log format the group carries, one that must match and one that must not.

### An API Gateway access log that holds no path (measured 2026-11-18)

An access log carries only the fields its stage's format names, and some of the fleet's REST stages
log `resourceId` and no request path. A search of such a log for a route's name then reads 0 while
the route was called: on 2026-11-18 that zero was reported as "nothing reached the gateway", and the
owner's own request was in the same log under its resource id. Read the format before you search:

```bash
export MSYS_NO_PATHCONV=1
aws apigateway get-stage --rest-api-id <id> --stage-name <stage> \
  --query accessLogSettings.format --output text
# a WebSocket or HTTP API: aws apigatewayv2 get-stage --api-id <id> --stage-name <stage> --query AccessLogSettings.Format
```

- **The format has no path:** map the route to its resource id first,
  `aws apigateway get-resources --rest-api-id <id> --query 'items[].[id,path]' --output text`, then
  filter the log on that `resourceId`. A greedy `{proxy+}` resource gives every path under it one
  id, so there the id narrows the search to the resource, not the route.
- **Or read the Lambda's own lines.** The backends' error, refusal and gate lines carry a `route`
  field (the request path). A request that succeeded can write no such line, so a zero there is no
  absence either.
- **Prove the zero with a control row in the same query:** a request known to have happened in the
  window, on the same stage, found through the same field.

Which stages log which fields, as last read: `vivreal-observability`, Logs.

## Matching an app's start-up line to cold starts

To prove every cold start logged a line (a "service started" event, for example), count the
start-ups from CloudWatch and the lines from wherever they are written, then match them:

- **Start-ups and whether they served** come from each log stream: its `INIT_START`, and a
  `START RequestId` in the SAME stream marks that start-up as served. A start-up that never served
  a request may never reach code that flushes its line, so split served from never-served before
  you compare.
- **Lines** come from their own store (Sentry Logs, for a line sent there), never assumed to be in
  CloudWatch, and carry only the keys they were written with. A match key the line does not carry
  (a function name on a line that names only the service) cannot be evaluated.
- **Match by group, not one to one.** Start-ups of one service whose `INIT_START`s fall within the
  window of one another form a group; each line counts once, in the group of the nearest
  `INIT_START` before it within the window (a window the start-up cannot outlast); a group passes
  when its lines number at least its served start-ups (or its start-ups, where every start-up must
  log). A "nearest start-up, each line once" rule collapses a burst of concurrent cold starts onto
  the LAST start-up and reads the others as lineless.
- **Controls:** served plus never-served equals the `INIT_START` count, served is at least 1, and
  planted lines in a burst are each placed by the matcher. Pin a control's numbers to the record it
  cites, over the window that record states (`vivreal-workflow:verification-discipline`).

## Windows shell traps (this machine)

- **Path mangling:** Git Bash turns `/aws/lambda/x` into `C:/Program Files/Git/aws/lambda/x`, and
  the CLI then reports a log group that "does not exist". `export MSYS_NO_PATHCONV=1` first.
- **`--max-items` emits a `NextToken`** into otherwise valid output, and a truncated JSON document
  can still parse. Prefer `--output json` and parse it with node or python rather than grepping
  text, and check that you parsed at least one event before trusting a count.
- **Encoding:** CRLF and cp1252 can corrupt piped output. Write JSON to a file, then read it.

## Where the other halves live

- Whether anyone would be TOLD about a failure, alarms and thresholds: `vivreal-observability`.
- Proving a deploy landed (stack state, artifact, health SHA): `vivreal-deploy-proof`.
- Sentry-side investigation: `vivreal-principal:researcher` with `vivreal-knowledge:sentry-tracer`, or `/sentry-trace` (the `vivreal-sentry` plugin).
- Per-service failure signatures (for example the CMS hourly social sync): the matching
  per-repo knowledge skill in `vivreal-knowledge`, such as `vivreal-cms-api-knowledge`.
