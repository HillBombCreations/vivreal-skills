# Read-only walk and capture harness

The one home for the harness traps that footage-recorder, tutorial-maker, help-page-producer,
qa-walker and marketing-auditor each learned on their own between 2026-10-13 and 2026-11-03. The
write rules (which login, the eight-step protocol, the never-list) stay in this skill's
`SKILL.md`; this file is how a browser script stays read-only and still sees the product as an
owner does.

## 0. Which identity

Four test identities exist, and no others (owners, 2026-11-04; every other test account, its business
and the platform review accounts were deleted; QA scratch-owner's removal never ran, and release B
walks use it by the owners' GOs). Each is resolved by placeholder, never written out:

- **The Vivreal Content demo business's agent sign-in**: the default for every read-only walk and every
  shoot. A write needs the owner's go, and its social channels are REAL: never Post, Schedule or Reply.
- **QA scratch-2**, through the `scratch2-owner` key of the QA account bundle (its name is key `qaAccountBundle` of `${VIVREAL_REPOS}/_wt/hq-main/.vivreal/private-names.json`): the one business
  where tests write freely (orders, refunds, Stripe TEST, destructive checks).
- **`canlook`**, a key of the same bundle: the non-admin member of QA scratch-2, for permission and role tests.
- **QA scratch-owner**, through the `scratch-owner` key of the same bundle: a shop selling through
  Stripe by sign-in in test mode, for test checkouts and the sales tax board. A write there needs the
  owner's named approval (only QA scratch-2 writes freely).

**Empty-state and first-run tests use a fresh sign-up** created for the test and deleted, with its
business, at the end of the run. No standing account is kept empty. Read one bundle key in process
(section 3), never the whole bundle.

**A walk lists every business it visits in its walk config** (release D, L-D-51), or the restore
cannot clear what it wrote. The walk plan names each business a walker signs into, `walk.config.json`
carries each as a group, and a sweep that adds a business adds it to the config first. Release D's
read-only sweep visited a business outside the config, and the one upgrade "shown" event the stack
wrote there was never logged, so the clean-up kept it. The recorder logging every upgrade write
whatever the group is a harness backlog row, not yet true.

## 1. Guard the browser context, not the page

- **Launch every Chromium with `--mute-audio`**, headed or headless (`chromium.launch({ args:
  ['--mute-audio'] })`, `launchPwaDevice({ ..., extraArgs: ['--mute-audio'] })` outside a QA walk;
  in a QA walk the harness's `openView` and `launchMuted` add it). Headless is not
  silent: on 2026-11-11 a test browser played a Studio sample video's sound on the owner's machine
  while he worked. Only a take that records sound on purpose leaves it off.
- **A QA walk runs Chromium, WebKit and Firefox, all through hq's walk harness** (P-walk-plan,
  WALK-THREE-BROWSERS; release D, L-D-38): every row that tests click, focus, touch or keyboard
  behaviour has a leg in each. Open each view with `openView(kind, logFile, { browser })` (`'webkit'`,
  `'firefox'`, default Chromium; the installed-app view is Chromium only), which arms this section's
  guard on the context before the row gets a page, blocks service workers in WebKit and Firefox, and
  mutes each browser its own way. Never launch a walk browser by hand: it has no guard. Check the
  three on the walk machine first with the hq onboarding doctor's `walk browsers` line, run in the
  checkout the walk loads its tools from; it prints the `npx playwright install <missing>` command to
  run there and installs nothing (`vivreal-product:qa-walker`, "Chromium, WebKit and Firefox").
  WebKit's console carried a production socket ticket, so every console line goes through the
  redactor below before it is written (H-R5-2).
- **Close a walk view only with `view.close()`**: it takes the context offline before closing it,
  because closing fires the page's `pagehide` handlers and the portal sends real deletes from them
  with `keepalive`, past the guard. Never `page.close()`, `context.close()` or `browser.close()` a walk
  view, and open no second page in it: one page closed inside a guarded context sends those writes
  in all three browsers, and a navigation away does in Chromium (both known, on the backlog).
- **Redact before anything is logged or thrown** (release D, L-D-49). A crashed `route.fetch` let
  Playwright's error print a request's Cookie header, with a demo login's refresh token, into a log
  and a transcript; the owners signed every session of that login out. Wrap `route.fetch`, request
  logging, console capture and any error a request can raise in a redactor that drops the `Cookie`,
  `Set-Cookie` and `Authorization` headers and any field whose name holds `token`.

- **Arm the guard on the context** (`context.on('request')` and `context.route`), never on one
  page. On 2026-10-15 a delete went through while a page-level request log stayed empty: the write
  came from a second tab, a popup or the portal's service worker, which a page listener never sees.
- **Answer a refused write with a readable 403, never an abort.** The portal queues a write for a
  later retry only when it gets no response at all, and that retry would run later, from the shared
  profile, with no guard.
- **Refuse to start while the portal's offline queue holds anything** (IndexedDB `vivreal-cache`,
  store `pendingMutations`). A queued replay lands after the take. Never empty the queue to get
  past it: those are someone's pending writes. Report what it holds and stop.
- **An empty request log is never proof that nothing was written.** Read the item back from a
  fresh process. The guard narrows the risk; the write protocol still applies in full.

## 2. POST reads to let through, anchored on host and method

A blanket "block every POST" signs the session out and blanks the screens being filmed. Each of
these is a read, or a write the app makes on view, and gets its own allow-list entry anchored on
the host and the method (never a broad pattern such as `/upload|presign|media/i`, which once
passed media-library deletes):

| Request | Why it must pass |
|---|---|
| `POST /app/api/proxy/user/refresh` | Blocking it signs the session out and hides every plan-gated block. This supersedes the older note that blocking the profile refresh "fails nothing" |
| `POST /app/api/proxy/get-media` | It signs image addresses; blocked, Studio and Socials tiles draw blank |
| `POST /app/monitoring` | The error-reporting tunnel under the portal's base path. Answer 200 with an empty body, so a walk never reports to Sentry |
| `POST /api/cart-quote` on a customer site | A quote; it writes nothing |
| `POST .../integrations/tiktok/creator-info` | A read |
| `POST .../recommendations/events` | A write the app makes on view: block it and count it as "blocked on view", never fail the take on it |

Not covered by any route guard: WebSocket frames.

## 3. Sign in, in process

- Read the walk secret with the AWS SDK, or `execFileSync` with the output captured, and never
  print it, log it, pass it on a command line or write it to a file. The secret's name comes from
  `${VIVREAL_REPOS}/_wt/hq-main/.vivreal/private-names.json`, never from a copy in a script.
- Use a scratch browser profile folder and delete any saved session state at the end.
- Allow the token refresh (section 2). A walk that blocks it films a signed-out portal.

## 4. Script mechanics

- **Write scripts with the Write tool**, never a heredoc or `node -e`: both collapse backslashes,
  and a hook refuses some of them.
- **Give every screenshot an absolute path** built from the script's own folder or the session
  scratchpad; a relative path lands wherever the shell happened to be.
- **A tool call over 120 s is moved to the background**, so run one take per call.
- **tsx leaks `__name` into `page.evaluate`.** Add
  `context.addInitScript('globalThis.__name = (f) => f')` before the first page loads.
- **Load Playwright from one place per process.** Two copies (an `.mts` import and a
  `createRequire` of another install) give two browser registries that do not see each other.
- **On Windows, every process a script starts hides its console** (release D, L-D-20): `windowsHide:
  true` on every `spawn`, `execFile`, `execFileSync` and `fork`, PowerShell with `-NoProfile
  -WindowStyle Hidden`, so a walk opens no terminal windows on an owner's screen.

## 5. Selectors and names

- **Hidden duplicates share a test id** (the phone and computer layouts both render), so match
  `:visible`, and read and click only the visible one.
- **Read accessible names from the accessibility tree**, not from `innerText` or a class name.
- **Text scans are case-sensitive.** Scan for the words as the product writes them, and lower-case
  both sides when the case does not matter.

## 6. Direct API calls

A direct call to Secure, CMS or Main (a proof, a read-back, a fixture read) carries the header
`X-App-Source: vivreal`, the same one the portal sends. Without it Secure answers "Missing or
unrecognised X-App-Source header" and files it in Sentry, so a walk's own probes show up as new
issues. Never send a deliberately malformed request to production: a walk's malformed probe has
reopened a resolved issue. On a production walk, also block the Sentry ingest host.

## Browser mechanics that read as defects

- **A cookie's `expires` is not token freshness.** A storageState cookie can say weeks while the JWT inside is dead: read the JWT's `exp`, and treat a capture that lands on the sign-in page as a failure.
- **"intercepts pointer events" names the blocking element.** Grep that class string first, before theorising about stacking contexts.
- **`locator.click()` scrolls a partly hidden element into view first,** so a "keeps scroll position" row fails falsely. Use `hasTouch` plus `touchscreen.tap` on a fully visible element.
- **Locator and input mechanics:** `getByText` with a string is a FULL match, a raw mouse press skips hit-testing, and a dialog is measured only after its animation settles.
- **Stripe's sandbox Checkout:** the page says Sandbox, not TEST MODE; Card is a radio; Link's save box is pre-ticked; there is no load event; storefront buttons are dead until hydration.
