---
name: vivreal-websocket-realtime
description: 'Use when working with Vivreal''s real-time / WebSocket infrastructure, the API Gateway WebSocket API and its VR_ws_* connect/disconnect/default/sendmessage Lambdas, the DynamoDB connection table, how backends push messages (execute-api:ManageConnections / postToConnection), and how the portal consumes socket events (e.g. live site-deploy progress, seeding collection rows in tests). Use when a real-time update isn''t arriving, a connection drops, you''re adding a push event, or reasoning about WS_ENDPOINT / WS_TABLE wiring. Triggers on: websocket, WebSocket, real-time, VR_ws, sendmessage, postToConnection, ManageConnections, WS_TABLE, WS_ENDPOINT, socket event, live deploy progress, connection table, $connect, $disconnect, push update not arriving.'
---

# Vivreal WebSocket / Real-Time Infrastructure

How live updates flow from the backends to the portal. Used for site-deploy progress and other server-pushed events.

## Architecture: API Gateway WebSocket API + Lambdas

- An **API Gateway WebSocket API** with the standard route Lambdas (deployed as `VR_ws_*`): **`$connect`**, **`$disconnect`**, **`$default`**, and **`sendmessage`**.
- Active connections are tracked in a **DynamoDB table** (`WS_TABLE`, resolved from SSM `<ssm-prefix>/shared/ws-table`). `$connect` writes the `connectionId`; `$disconnect` removes it.
- The endpoint backends post to is **`WS_ENDPOINT`** (the API Gateway Management API endpoint, resolved from SSM `<ssm-prefix>/shared/ws-endpoint`; `hb-api-secrets` is deleted).

## Deploy and runtime (read 2026-11-19)

- **The stack deploys from `main` only, by a dispatch.** VR_Secure_API's `websocket.yml` is
  `workflow_dispatch` only, and its deploy job runs only when `github.ref` is `refs/heads/main`: a
  dispatch on `stable` or a release tag is skipped and still reads green. So the websocket stack is
  NOT on Secure's release train; it ships what `main` holds when someone dispatches it.
- **Node 24 since 2026-11-19.** `websocket/cfn-template.yaml` on `origin/main` says `nodejs24.x`;
  release B moved it with Secure's runtime row (#401) and a `websocket.yml` dispatch on `main` the
  same day, and its roles carry the workload permissions boundary. Read the template and the
  functions' runtime before you say which runs.

## How backends push a message

- A backend posts to a connection via the **API Gateway Management API** (`postToConnection`), which requires the **`execute-api:ManageConnections`** IAM permission, granted by the **`Lambda-Webhook`** managed policy (attached to all 5 CMS Lambdas + Secure createSites; it also grants DynamoDB CRUD for the connection table). See `vivreal-iam-secrets`.
- VR_Secure_API has a `socket.js` push helper. The primary live use is **real-time site-deployment progress** during the Step Functions pipeline (`createSites` → states emit progress; see `vivreal-site-deploy-pipeline`).
- A `postToConnection` to a **stale `connectionId` returns 410 Gone**, the standard pattern is to delete that entry from the DynamoDB table on 410.

## How the portal consumes socket events

- The portal subscribes to the WebSocket API for server-pushed updates. Example: live deploy progress on the sites flow; and the e2e tests note that collection rows can be seeded **via the WebSocket socket-event path** (`CollectionsScreen` can receive rows over the socket rather than only from the server fetch).
- WebSocket / real-time infrastructure is listed as an **in-progress** area in the portal, expect partial coverage; not every screen is wired to live events yet.

## The portal's live updates are a state machine (release D, F490; portal at `2d2eb5f1`; the `$connect` ticket check is live with D1's socket stack, the portal's machine ships in release D; live once that step's deploy is proven)

`src/lib/realtime/liveUpdatesMachine.ts` is a pure transition table (rows T00 to T36, F0) and `src/hooks/use-socket.ts`
its interpreter. Phases: `IDLE`, `CONNECTING`, `OPEN`, `LIVE`, `RETRYING`, `POLLING`, `UNSEEN`, `OFFLINE`, `NO_SESSION`,
`REFUSED`. Each socket opens with the groupId and a fresh short-lived ticket on its URL (the `$connect` authorizer reads
both, live with D1); the ticket read and the handshake each have a deadline; the socket writes once open, so a half-open socket after
a network switch is found; and from `POLLING`, `UNSEEN`, `NO_SESSION`, `OFFLINE` or `REFUSED` it comes back on its own
(the page shown again, the network back, a session), where the old hook gave up after eight tries for good. A reply
belongs to an attempt by `seq`, so a stale reply changes nothing.

## Debugging a missing real-time update

1. **Connection alive?** Check the DynamoDB connection table for the `connectionId`. A dropped/idle socket won't receive pushes.
2. **Push permission?** The pushing Lambda needs `Lambda-Webhook` (`execute-api:ManageConnections`). Missing it → push fails silently / `AccessDenied`.
3. **Stale connection?** A 410 Gone on `postToConnection` means the client disconnected, the entry should be purged.
4. **Right endpoint?** `WS_ENDPOINT` must be the API Gateway Management endpoint for the deployed WS API stage.
5. **Deploy-progress specifically** → trace the Step Functions execution (the states emit the progress); if the state machine is fine but the UI is silent, it's the socket layer, not the pipeline.

## Sources of truth

`VR_Secure_API/CLAUDE.md` (`socket.js`, WS_ENDPOINT/WS_TABLE env, createSites WebSocket progress), the `Lambda-Webhook` policy in the CMS/Secure IAM tables, the portal `CLAUDE.md` (WebSocket in-progress + the CollectionsScreen socket-seed note). Deployed functions: `VR_ws_*` in the AWS account.
