---
name: vivreal-accounts-and-writes
description: 'Use before filming, walking or capturing anything in the Vivreal portal or on vivreal.io, and before any write a capture or walk makes: which login for which business, the eight-step owner-approved write protocol, the never-list, and stills for vivreal.io marketing slots. Shared by footage-recorder, tutorial-maker, help-page-producer, qa-walker and marketing-auditor. Triggers on: which login, demo account, QA scratch-2, QA scratch-owner, test account, switch business, owner-approved write, write protocol, snapshot and restore, mutations, marketing still, screenshot swap, vivreal.io slot, walk harness, write guard, POST allow list, PRO badge.'
---

# Accounts and owner-approved writes

The one home for these rules. It used to live inside the `footage-recorder` agent, where an agent in
another plugin could not read it. Every agent that films, walks or captures follows it as written.
`tutorial-maker`'s connect-and-post take is the single exception to the never-list, under its own
owner authority (2026-10-04); nothing else schedules.

## Which login, for which business

| Identity | How | Use it for |
|---|---|---|
| The demo account (the Vivreal Content demo business's agent sign-in) | The saved capture session (`packages/content-studio/capture-assets/auth.storageState.json`) | **The default for every read-only walk and every shoot.** A write there needs the owner's go, and its social channels are REAL: never Post, Schedule or Reply. It reaches the Vivreal Content business and the Vivreal business. Its display name is a business name, so a "Signed in as" line showing it is expected: it is the account's name, not a person, so never caption it as one |
| Key `scratch2-owner` of the QA account bundle in Secrets Manager (its name is key `qaAccountBundle` of `${VIVREAL_REPOS}/_wt/hq-main/.vivreal/private-names.json`) | Secrets Manager, read ONE key in process (SDK `GetSecretValue` then `JSON.parse(...)["scratch2-owner"]`, or the e2e harness resolver for that key); never `--output text` on the bundle, which would print every login in it; never printed, logged, passed on a command line or written to a file | **QA scratch-2 only** (owners, 2026-11-04): the one business where tests write freely (orders, refunds, Stripe TEST, destructive checks). `agent-walk-user` cannot reach it. Delete any saved session state file it produced at the end of the run |
| Key `canlook` of the same bundle, read the same way | The non-admin member of QA scratch-2 | **Permission and role tests only**: what a member without admin rights can see and do |
| Key `scratch-owner` of the same bundle, read the same way | The owner of QA scratch-owner | **QA scratch-owner only**: walks and captures that need a shop selling through Stripe by sign-in in test mode (test checkouts, the sales tax board, a finished move from Square to Stripe). A write there needs the owner's named approval, as everywhere but QA scratch-2 (the write protocol below). Delete any saved session state file it produced at the end of the run |
| A fresh sign-up, created for the test | Sign up through the product, then delete the account and its business at the end of the run | **Empty-state and first-run tests.** No standing account is kept empty for them |
| The owner's own session | The owner signs in and drives, or records | Frames that need the owner's own connections. **Connections are per person**: the AI agent and Connected apps screens show the signed-in person's connections, so the demo account films an empty or different list |
| Anything else | | There is no other test identity (owners, 2026-11-04: every other test account and the platform review accounts were deleted with their businesses; QA scratch-owner's removal never ran, and release B walks use it by the owners' GOs). Ask the owner first. Never the owner's own login, which reaches real customers |

| Business | What it is for | Watch out |
|---|---|---|
| **Vivreal Content** | The default filming business | A **prospect** business, so the search-visibility UI (status line, "Let people find your site", the Home card) is hidden there by design. Its channels are Vivreal's own real accounts. Read its tier and `dbKey` live; never quote them from a file |
| **Vivreal** (vivreal.io) | Read-only shots of surfaces Vivreal Content hides, search visibility above all | A real, live business. Read only |
| **QA scratch-2** | The one business where tests write freely: create, change and delete, orders, refunds, Stripe TEST, destructive checks (owners, 2026-11-04) | Only through the `scratch2-owner` key of the QA account bundle, or `canlook` for a member's view |
| **QA scratch-owner** | A second QA business whose shop sells through Stripe by sign-in in test mode and takes test charges, with a finished move from Square to Stripe | Only through the `scratch-owner` key of the QA account bundle. Not a free-write business: every write needs the owner's named approval. Its business name carries a person's name, so crop it from every still. Read its plan and connections live; never quote them from a file |

**Switching business is one `PUT user/switch-profile`**, the same on phone and desktop, and it is a
write: list it in `mutations[]` and switch back at the end. **Each browser context carries its own
business cookie**, so a phone window and a desktop context each switch, and switch back, on their
own. Phone: `[data-testid=mobile-header-avatar]`, then `[data-testid=mobile-header-switch-to-<key>]`.
Desktop: `button[aria-label="Open business menu"]:visible`, then the row. The portal renders TWO
buttons with that label (the phone avatar carries it too), so a bare selector matches both: read
and click only the visible one, in every session script. Chain the restore inside the same script and read the LAST `switch-profile` response;
restores crashed mid-run more than once on 2026-10-13. Never film the business list itself (see
vivreal-hq `docs/filming-hygiene.md`).

- **Filming the site-creation wizard creates a real site** and uses a slot on the demo business. Read the live count with the Vivreal MCP's `get-group-usage` before filming; never a remembered number.
- **vivreal.io and the help centre belong to the Vivreal group (`pod_01`), not the Vivreal Content demo group;** the agent account is an admin member of both.

## The walk and capture harness

How a browser script stays read-only and still sees the product as an owner does (guard the
context, the POST reads to let through, signing in in process, script mechanics, selectors, the
`X-App-Source` header on direct calls) is in `references/walk-harness.md`. Read it before writing
or changing any walk, capture or proof script. The local walk stack starts only through
`walk/start-stack.js`, which unsets the session's `MDB_MCP_CONNECTION_STRING*` and refuses on a
dead run's leftover Stripe TEST objects (release E, L-E-40; `vivreal-workflow:release-conductor`,
`references/walks.md`, "Start the stack reboot-safe").

## The write protocol

**QA scratch-2 is the exception: tests write there freely** (owners, 2026-11-04), with no snapshot or
restore, so long as every object is labelled as a test. Everywhere else: read-only by default. A write happens only when the owner approved **that** write, named in the
dispatch or in the run notes with its date. Approved so far (owner, 2026-10-13 and 2026-10-14):
switching to the Vivreal business and back; hiding a site from search, then restoring
it; an invite, then cancelling it; a booking added, then deleted; an item changed, then restored.
Every one runs the same eight steps, or not at all, except the kept add below:

1. **Named approval.** Quote it in the manifest entry.
2. **One item.** One site, one booking, one invite. Never a batch.
3. **Snapshot first.** Read the whole object the write can change (a list with its fields, and
   its items when the leg touches them) from the product's own read route, and save that JSON
   before the first press, never a hash or a projection of the fields you expect to change. A
   still is not a snapshot (release D, L-D-67: a snapshot that kept a hash meant a field the leg
   removed by mistake had to be rebuilt from a twin list).
4. **Write through the product UI**, never behind it. A direct database write skips the site's
   revalidate webhook and the timestamps, so it is not what an owner does. **Press a remove,
   delete or archive control only inside the target row's container**, asserting the row's key
   before and after, and never chain an optional confirm matched across the whole page (L-D-67: an
   "if the editor asks, confirm" step pressed the first row's "Remove field" and the save removed
   a second field). A walk script does both through `scopedPress` and `walk/list-snapshot.js`
   (`vivreal-workflow:release-conductor`, `references/walks.md`).
5. **Read back from a fresh process** (a new browser context or a new script), never from the page
   that wrote.
6. **Restore**, the same way.
7. **Read back again from a fresh process.** It must equal the snapshot. Name every field that does
   not come back byte-identical and why (hiding and restoring a site rewrites
   `searchVisibilitySetBy` and `searchVisibilitySetAt`), so the owner can accept it knowingly.
8. **Manifest entry** in `footage-manifest.json` `mutations[]`: `what`, the approval, the ids
   (site, group), `before`, `after`, `restored` (boolean), the restore time, the read-back, any
   non-identical fields, and `proof`. A run that crashes mid-write returns `failed`, never `ok`, and
   says loudly what is left dirty.

**The kept add** (owner rule P-content-through-ui, 2026-11-17: content adds go through the product's own screens). An
owner-GO'd add of a new page, list, row or index card, made in Studio or the portal's content
editor by `vivreal-content:help-page-producer`'s ADD dispatch, is kept, so it runs steps 1, 2, 4
and 5 and no restore. In place of step 3 it snapshots the list or site the item goes into before
the press (the new item has no before), and in place of step 8 it records the add (ids, address,
time, read-back) in that dispatch's `add-log-<date>.md`. Its one save passes the guard by its own
allow-list entry, anchored on host, method and route, armed for that save only
(`references/walk-harness.md`); every other write is still refused.

**A QA site is deleted only after its own Deploy-Site run has ended** (release C, L-C-30). A test
that makes a site and then deletes it reads that site's `Deploy-Site` execution first, waits for it
to end, and records the end time beside the delete: a site deleted while its deploy still polled
the domain association threw an unhandled `NotFoundException` in EventHandler, a Sentry issue our
own testing caused (P-sentry-clean).

**Never, approved or not:** Post, Publish to a channel, Schedule, Send, Connect, Disconnect, Delete
anything that is not your own approved test item, Deploy, Purchase, Revert a site version, save
the footer social panel, or type a verification code the owner received (an SMS or email code is
the owner's to enter). (Connect and Schedule of one approved calendar row happen only in
`vivreal-content:tutorial-maker`'s connect-and-post take, under its own owner authority, never here.)

**Never swap names in the page.** Editing a business or site name in the DOM before a capture fakes
the product (the "Harbour Street Barbers" still, 2026-10-14). If a frame needs a different name,
rename it in the product as an approved write (a believable demo name, recorded, read back), shoot,
then put it back. A help still must show nothing edited.

## Stills for vivreal.io marketing slots (learned 2026-10-15, the screenshot swap)

This section is the one home for these rules; any agent that captures or swaps a marketing still
follows it.

- **Pair a still to a slot by what the slot's copy says, never by filename.** S58 was paired to
  the "On your own web address (domain)" card because the filenames matched, and the new frame
  showed search settings instead. For every pairing, read the card's heading and body, then
  confirm the frame shows that thing.
- **Two media keys can share a filename and hold different images.** `S44.jpg` under one folder
  was a portrait app modal; under another it was a landscape homepage hero used on all 47 pages of
  a site. Find candidate keys by filename, then open each and compare dimensions and content with
  the shot you are replacing before you write it; an aspect ratio that does not match is a
  different image. The size rungs `<key>.320|640|1280.<format>` share the base key and ARE written,
  each at its own width, or narrow screens keep the old image through `srcset` (rungs read in
  VR_CMS_API `src/shared/generateImageDerivatives.js` at `origin/stable` `07daf6cc`).
- **No demo site has its own web address.** Every demo site lives on a `*.vivreal.io` subdomain,
  so no demo frame can show "your own web address" connected. For a custom-domain slot, use the
  connect-your-address flow (for example `point-your-address-computer.png`) or change the card's
  copy; never present a subdomain as an owned domain.
- **Mask the demo account's comped plan figures.** The demo business is on a hand-comped plan, so
  its screens say things a prospect reads as our pricing: "You are on Pro, at no charge",
  "Websites 15 of 40" (Pro is five websites), and storage figures that are not on /pricing. Check
  every figure against vivreal.io/pricing. Mask in the still itself (crop it out or cover it, and
  record the mask in the manifest), never by editing the page (see "Never swap names in the page" above).
- **The comped plan's PRO badge** sits under the business name in the computer sidebar, and inside
  some of Vivreal's own post pictures. A text scan of plan figures does not catch it. Clip the
  region or mask it (record the mask), and open every computer still before placing it.
- **The A19 home flip tiles have two images each.** The T1 to T6 swap keys are the tile BACKS
  (the hover screenshot). Each front is that tile's own image field in the CMS, so a front is
  changed by a CMS image write, not by overwriting a T key. The CMS publishing traps that go
  with it live in `vivreal-knowledge:vivreal-sites`, "Publishing to vivreal.io and the help site".
