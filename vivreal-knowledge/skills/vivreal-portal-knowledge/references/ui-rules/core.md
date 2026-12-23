# Portal UI rules, core: the owners' corrections, as standing rules

**The split** (process tune-up design section 4, review-1 B-12). This core holds every rule more
than one kind of screen keeps (sections 3, 4, 7, 8, 9, 11, 12, 14 and 16), the framing below and the
gaps list; each kind of screen has its own topic file beside it, listed in the index
(`../ui-rules.md`). Section numbers and rule ids are the ones the rules always had, so a citation
such as PAGE-3 or "section 15" still finds its rule. `scripts/check-definitions.mjs` rule 18
(`ui-rules-split`) fails a rule that is missing from these files or defined in two of them.

**What this is.** Every UI correction the owners have made to the portal, written as a rule with
the shared component that does it right. The owners kept catching the same misses in portal
builds: a help mark on a row of its own, cards of different heights and casing, bare selects and
inputs beside the styled ones, hand-built tabs, a sheet that would not scroll, a page that froze
after a save, posts that did not look like their platform. Each rule below is one of those
catches. Read this core and the topic file for every kind of screen a change touches before any
portal UI work, and check those rules again before reporting the change done
(`vivreal-principal:portal-coder`, "UI pre-done checklist"). The same rules bind every step, so
design, build, review and walk hold one idea (release B, L-B-46): `vivreal-principal:designer`
reads every ui-rules file (this core and each topic) before a portal or customer-site screen design
and cites the ids each screen follows; `vivreal-principal:reviewer` reads every ui-rules file and
checks every changed screen against them in a design review (artifact rubric 4a) and a diff review
(workflow item 2a); `vivreal-product:qa-walker` gives every changed screen a rules row in the walk
plan.

**Source.** The owners' record, vivreal-hq `docs/standards/portal-ui-feedback.md` (private): owner
items `UF-001` to `UF-113`, approved agent corrections `A-01` to `A-12`, the 80 rules in 14
themes, the gaps, and the owners' answers to its framing questions (2026-11-19). The ids after
each rule cite that record; the owners' own words live only there. Where an answer of 2026-11-19
changed or settled a rule, the rule says "owners, 2026-11-19". An owner correction that came after
the record carries its own date and its backlog row or lesson instead (PAGE-9, TITLE-6), making 82
rules here; PAGE-3 carries a later owner broadening (L-C-23). Release D adds three from the owners'
walk (SHEET-7, FORM-10, FORM-11; lessons L-D-21, L-D-25), making 85. Beside them stand section 15, the
floor every customer site clears (UI-F1 to UI-F9), and section 16, accessibility (ACC-1 to ACC-13).

**Paths.** Every path is in `${VIVREAL_REPOS}/Vivreal_Portal_Mobile/`, read at `origin/stable`
`9974e41b` (v0.46.0). Re-read a file at the current deployed line before you rely on it; a moved
path is a reason to look, never a reason to hand-build. **Release C** adds three shared components,
read at its approved head `cf76b401` (`release-c/portal` #497) and live since 2026-11-24 in portal v0.47.0 (`origin/stable` `429e1b00`): `IconLine`
(`src/components/UI/icon-line.tsx`, TITLE-6), `SheetHeader` (`src/components/UI/sheet-header.tsx`,
HELP-1, HELP-3, TITLE-1, SHEET-3; gap G4) and `SearchableSelect`
(`src/components/UI/searchable-select.tsx`, SEL-3; gap G2). All three files are present at `429e1b00`;
`sheet-title-row.ts` is not. **Release D**, read at its approved head `2d2eb5f1` (`release-d/portal`,
pending: ships in release D with step D14; re-read at `origin/stable`; live once that step's deploy is proven), adds the field pieces in `src/components/UI/` (F529):
`Field`, `FieldGroup`, `FieldRow` and `FieldLabel` (`field.tsx`), and `ColorField`, `DateField`,
`MoneyField`, `SearchField`, `SliderField` and `TimeField`; `PageTypeCard`
(`src/components/Sites/Studio/PageTypeCard.tsx`, F194); the one Make a copy rule and its words
(`src/lib/copy/makeACopy.ts`, F792); and Studio's `usePanelViewHeading` (F548). Its guards, in
`tests/unit/lint/`: `noNewBareFormControls`, `fieldBoxIsTheField`, `noHandBuiltTwins`,
`fieldLabelIsDark` and `noSidewaysControlStrips`.

**Gaps.** A rule whose "Use" names a gap has no shared component for that part yet. Do not
hand-roll one and do not copy a hand version: ask the owners first (the list is at the end of this core).

**Framing.** When the look, the placement, the order or the shape per width is not settled by a
rule here, by the record, by an owner-approved mockup the plan names, or by the owner-approved
plan, stop building that piece and report the question to whoever dispatched you, who asks the
owners (PROC-5). Never pick one to keep moving.

**Words are not a framing question** (owners, Justin 2026-11-21T00:51:53Z, L-C-02). The words that
frame a feature, and every other owner-facing line, are approved by a voice pass against vivreal-hq `brand/voice.md`
(`vivreal-product:marketing-auditor`) plus the reviewer's pass of the piece that carries them;
there is no owner word sitting. Write the wording you recommend, list it as drafted for that pass,
and keep building. Owners still decide features, behaviour, looks and mockups.

## 3. Help marks and header rows (5)

- **HELP-1. A help mark never takes a row of its own.** On a page it sits on the board's sentence
  row; in a sheet or a dialog it sits beside the title, just before the close, at every screen
  size, computers included (owners, 2026-11-19). (UF-038, UF-053, UF-056, UF-060, UF-100, UF-110)
  Use: `PageBoard`'s `help` (`src/components/Universal/PageBoard/index.tsx`); in a sheet or a dialog,
  `SheetHeader` (`src/components/UI/sheet-header.tsx`; `sheet-title-row.ts` is gone since release
  C), which Add a page draws on at release D's head `2d2eb5f1` (F194). Gap G4 lists the shells that
  had no help slot; check one at the deployed line before you rely on it.
- **HELP-2. Header icons centre on the title's first line and their whole 44px answers a tap;** the
  title and subtitle wrap rather than squeeze. (UF-101, UF-103, A-04) Use:
  `SheetHeader` (its icons sit on the title's first line; see TITLE-6 for older iOS).
- **HELP-3. One header arrangement everywhere:** back, title or sentence, help, one create action,
  "...", close, in that order. A difference is a named variant of the shared header, never a
  hand-built one. (UF-038, UF-047) Use: `PageBoard` (`back`, `fallback`, `help`, `primary`, `more`,
  `trailing`).
- **HELP-4. One help link per surface, and it opens its article, never the help home.** (UF-021,
  UF-040) Use: `HelpLink` (`src/components/Universal/HelpLink/index.tsx`): `row` in a header,
  `sentence` at the end of an empty state's line.
- **HELP-5. Help is light:** a link to the article beside each piece, not videos everywhere.
  (UF-021, UF-087) Use: `HelpLink`.

## 4. Titles and long words (6)

- **TITLE-1. A title wraps to at most two lines, then cuts with "..."** (owners, 2026-11-19, for every
  title: page, sheet, dialog and card). A page board sentence is at most two lines at 360 with its
  controls present; copy that needs three is rewritten. A heading follows what the person is on,
  never what they are browsing. (UF-025, UF-044, UF-101) Use: `PageBoard`;
  `SheetHeader`. **A name beside a state word** (Studio's top bar, the site picker, the Home tile)
  wraps to two lines, then "...", and is never narrower than 96px (F724, F750, F816: `StudioBar.tsx`,
  `src/components/NavigationTabs/SitePicker/index.tsx`). Gap G4: `FullScreenDialog`, `StepDialog` and `BusinessDialogShell`
  cut their titles at one line, and no shared two-line title exists.
- **TITLE-2. A heading never shares a row with a button in a way that squeezes it into a column.**
  (UF-025) Use: `PageBoard` (its create action is a 44px "+" below 640).
- **TITLE-3. A long name never pushes a page sideways:** the text is `min-w-0` and wraps, and an end
  slot caps its width. (UF-035, UF-052) Use: `NamedRule`
  (`src/components/Universal/NamedRule/index.tsx`).
- **TITLE-4. The words that tell two things apart are never cut:** a product's size or option, a
  sheet's own name, a button's label (A-07; owners, 2026-11-19). Use: the two-line rule above;
  where a cut would still hide them, the layout gives them a line of their own.
- **TITLE-5. Names show exactly as the owner typed them:** item and product names on a portal card
  keep the owner's casing whatever the shop's style, and the live site keeps its own look (owners,
  2026-11-19). One casing rule across a card. (UF-111) Use: no shared component; the order card's
  item lines (`OrderItems.tsx`) take the shop's capitals today, which this rule replaces.
- **TITLE-6. An icon and its words are one unit: they never wrap apart** (owner, Justin 2026-11-23,
  release C lesson L-C-19, after the record). In every icon-plus-label row (a heading, a status
  line, a button, a chip, a list row) the icon sits on the first line of its text, at a fixed size
  that never shrinks, aligned to that first line; the words wrap only inside their own box beside
  the icon, never under it, and no row ever holds only an icon. The pickup page's heading "Still
  Ready for pickup" dropped below its info icon on an owner's iPhone, leaving a row with only the
  icon (D-OWN-1). Check every such row at 320 and 390 with its longest real words. Use: `IconLine`
  (`src/components/UI/icon-line.tsx`, release C, `cf76b401`): one row that never wraps, the icon in a
  box one line tall (`h-[1lh]`) that does not shrink, the words in a `min-w-0 flex-1` box; put the
  text's size and line height on the row. Its tests: `tests/unit/releaseC/dOwn1IconLine.test.ts` and
  `e2e/pickup-heading-beside-mark.spec.ts`. On a line without it (`9974e41b`), never hand-roll a
  second shared one. **Older iOS** (F669 N1): Safari before 16.4 has no `lh` unit, so a box sized in
  `lh` carries an `em` fallback (`.sheet-icon-on-title` in `src/styles/globals.css`).

## 7. Tabs and section switching (5)

- **TAB-1. One section switcher on every page: `SectionSwitcher`.** A segmented track below `md`,
  underline tabs from `md`, and a "Section" chip that opens a sheet when the labels do not fit at
  360. (UF-029, UF-045, UF-113) Use: `src/components/Universal/SectionSwitcher/index.tsx`.
  `src/components/UI/tabs.tsx` has no importers: never import it. Known miss (G1): Campaigns
  hand-builds its own tabs (`src/components/Campaigns/CampaignList.tsx`); moving it onto the
  switcher is owner-approved (TAB-4).
- **TAB-2. No nested tabs.** A page that carries two hierarchies gives each its own home. (UF-020)
  Use: `SectionSwitcher`, one level.
- **TAB-3. An in-context switch (list or grid, two to five choices inside a form) is a
  `SegmentedControl`, never page navigation.** (UF-020) Use: `src/components/UI/segmented-control.tsx`.
- **TAB-4. Tabs open on what the owner wants first:** live and sent work first, drafts after. On
  Campaigns that is the sent campaigns first and Drafts second, on the shared switcher (owners,
  2026-11-19). (UF-019) Use: `SectionSwitcher`, its first tab the default.
- **TAB-5. Never a sideways-scrolling tab strip,** or any sideways strip of controls. (UF-006) Use:
  `SectionSwitcher`'s chip and sheet when the labels do not fit.

## 8. Page layouts (9)

- **PAGE-1. Lay a page out for the owner's job, not by copy and paste:** one heading primitive, one
  header arrangement, one container; a difference is a named variant. (UF-026, UF-027, UF-028,
  UF-047, UF-050) Use: `PageBoard`, `PageContainer`, `NamedRule`.
- **PAGE-2. Every page uses the shell:** `PageContainer` (full width with gutters), the `PageBoard`
  heading row, at most two rows between the heading and the content (a switcher, a status line, a
  toolbar or a lead rule), and `NamedRule` for sections. (UF-024, UF-029, UF-030, UF-031, UF-076)
  Use: `src/components/Universal/PageContainer/index.tsx`, `PageBoard`,
  `src/components/Universal/PageToolbar/index.tsx`, `NamedRule`; guards `e2e/page-tops.spec.ts` and
  `tests/unit/components/Universal/pageTopRules.test.ts`.
- **PAGE-3. What we most want people to see sits in the first screen, with no scroll** (broadened by
  the owner, Justin 2026-11-23, release C lesson L-C-23: "People do the least amount of work
  possible so they will likely do the least amount of scrolling"). In the installed app at 390 by
  797 the first item sits above the tab bar. Selling points, offers, the recommended choice and any
  line that changes a decision sit inside the first screen at 390, above the options they affect,
  never only in a footer or after a list: the free year offer first sat under the plan grid and
  needed a fix (D-P1-3). Where cards stack on a phone or a tablet, the recommended option goes first
  (on the plans and pricing pages, Pro first, then Basic), chosen on purpose, never the order a wide
  screen reads left to right. The DOM order matches the visual order, so a screen reader meets it
  first too. Check it by measuring each named piece's box against the first screen at 390. (UF-076,
  UF-095, UF-109) Use: `PageBoard` plus `PageToolbar`.
- **PAGE-4. No summary tile rows, ever:** no strip of three or four tiles across the top with the real
  content below. (UF-002, UF-015) Use: a band, the board's sentence or uneven columns.
- **PAGE-5. Desktop is its own deliberate pass:** extra width buys more content, never floating dead
  space or a column of air. Lists, boards and dashboards stay full width; forms, settings and long
  text cap at a readable width, centred (owners, 2026-11-19). (UF-002, UF-004, UF-037, UF-046,
  UF-082) Use: `PageContainer` for the full width. Gap: no shared capped width for forms and
  settings exists. `PageContainer`'s own note says a paragraph and a lone form field "keep their
  own measure (about 68 characters, about 480px) INSIDE a full-width section whose named rule spans
  the whole width", set on the paragraph or the field, because "nothing is centred in air". The
  owners' answer replaces PageContainer's note for forms and settings; ask only how wide, and where
  the cap lives.
- **PAGE-6. One create action on the heading row, the rest behind "...", every button in the
  product's style.** (UF-038, UF-042, UF-076) Use: `PageBoard`'s `primary` and `more`
  (`src/components/Universal/PageMoreMenu/index.tsx`); `Button` (`src/components/UI/Button/index.tsx`).
- **PAGE-7. Keep page actions where the owners put them:** the dashboard's quick actions last, under
  the content, never in a side rail; Support before Visit site. (UF-001, UF-010) Use:
  `src/components/Dashboard/QuickActions/index.tsx`, in its place.
- **PAGE-8. Never a horizontal scroll, anywhere.** (UF-006, UF-036, UF-052) Use: `NamedRule` (a long
  name yields) and `SectionSwitcher` (a chip, never a strip). Nor a wrap into a tall stack: what fits
  plus a More chip or a sheet (P-no-sideways-scroll; release D OWNER-5). Guard:
  `tests/unit/lint/noSidewaysControlStrips.test.ts` fails a new `overflow-x-auto` or
  `overflow-x-scroll` in `src/components`; three named scrollers stay (the composer's photo rail and
  two version diffs).
- **PAGE-9. Short paired controls share one row on a phone.** A pair like Show and Sort by sits on
  one row at phone width, half the width each, whenever both fit at 390 with their labels and their
  longest value; they stack only when they do not fit. (owner feedback 2026-11-19, F566; added after
  the record's 80) Use: two `UI/select` fields side by side in a two-column grid, each keeping the
  field box (SEL-2); no wrapper component. Known cases, both named by F566: the Sales products list
  (`src/components/Integrations/Pages/Stripe/Sections/products.tsx`), which stacks them today, and
  Orders' Show select, once a second control joins it
  (`src/components/Integrations/Pages/Stripe/Sections/orders.tsx`, which has Show alone today).

## 9. Performance and freezes (4)

- **PERF-1. One scroll lock per sheet, owned by the sheet;** a wrapper never locks again. A test opens
  and closes it and asserts that the body's `position` and `overflow` and the html `overflowY` are
  empty afterwards. (UF-092) Use: `ViewItem`'s lock (`src/components/Universal/ViewItem/index.tsx`);
  `tests/unit/releaseB/p378MenuButtonScrollLock.test.ts` is the test shape. Gap G5: a second hand
  copy lives in `src/components/Group/InviteUser/index.tsx`, and no shared, counted lock exists. Do
  not write a third; ask.
- **PERF-2. One request per need per page.** (UF-088) Use: one shared fetch per page; no component.
- **PERF-3. Changing a period shows loading in the layout's shape and settles without a jump.**
  (UF-043) Use: the screen's own skeleton (the `Client` and `Loader` split).
- **PERF-4. After any save the screen stays responsive, on every save path and every heavy list you
  touch.** Right after the save, the screen scrolls and takes input in the installed app at 390,
  and in a computer browser, where the document is the scroller. The owners know of no other frozen
  screen, which does not mean there is none (owners, 2026-11-19), so the check is general; the
  known example is a product sheet on Sales that left the page unable to scroll after a save. (UF-092)
  Use: the PERF-1 test shape.

## 11. Phone first (5)

- **PH-1. The installed app at 390 is the main mobile view.** Check it first, then the 390 browser,
  then 1440. (UF-058, UF-069, UF-108) Use: no component; the check itself.
- **PH-2. Design for standalone spacing;** never add or double a safe-area inset. (UF-048, UF-055)
  Use: `PageContainer` (adds none) and `src/components/AppChrome/index.tsx` (owns the inset).
- **PH-3. Both widths, every time.** (UF-004, UF-020, UF-024, UF-046) Use: no component; the check.
- **PH-4. Where a header holds icons, also check 320 and 360.** (UF-101) Use: no component; the
  check.
- **PH-5. Every control is a 44px target and its whole area answers a tap,** measured in a real
  browser. (UF-072, A-04) Use: `Button`; `SHEET_ICON_ON_TITLE_LINE` in a sheet header.

## 12. Copy (4)

- **COPY-1. Words follow vivreal-hq `brand/voice.md`:** zero em or en dashes, words an owner uses, US
  spelling (calendar, canceled, color), and never "tap" said to someone on a computer. (UF-063, A-11)
  Use: no component; the voice guide.
- **COPY-2. Search words are plain:** "show up when people search online", never SEO, meta or one
  search engine's name. (UF-061) Use: no component.
- **COPY-3. Every word on screen is true:** name every option a feature supports, say a setting from
  the owner's side (delivery is the owner's offer), one name per state. (UF-003, UF-008, UF-078,
  A-09, A-12) Use: no component.
- **COPY-4. An icon that could be misread carries a word.** Support keeps its headphones icon, with
  its word beside it (owners, 2026-11-19). (UF-010) Use: the existing support entries; never swap
  the icon.
- **Make a copy, one rule at every door** (release D, F792 CR-1 to CR-3, owners COPY-D): the control
  reads "Make a copy", never "Duplicate" ("Copy these hours to other days" is the one exception by
  meaning). On a phone it sits in the thing's own "..." menu directly after Edit, first where there is
  no Edit; on a computer directly beside Edit. **Never adjacent to Delete or Remove.** The copy is
  "Copy of {name}" on the owner's own name only, never on words the site prints. Use: `MAKE_A_COPY`
  and the copy words in `src/lib/copy/makeACopy.ts`.

## 14. How UI work is done (5)

- **PROC-1. Sweep the neighbours:** a fix for a reported UI defect covers every screen with the same
  cause, as one shared fix (owner rule P-neighbours). (UF-054, UF-059, UF-110, A-01) Use: no
  component.
- **PROC-2. Build the approved mockup exactly, at every width,** including its live parts; report
  anything narrower as a deviation before review. (UF-105, A-03, A-08) Use: no component.
- **PROC-3. Prove a layout by measuring the rendered page** (a box read from the browser, or a
  screenshot you opened), never by asserting class names. (the record's PROC-3) Use: no component.
- **PROC-4. A look change gets an owner-approved mockup first.** (UF-098, UF-105, UF-108) Use: no
  component.
- **PROC-5. When the framing is not settled, ask the owners before building.** Stop that piece and
  report the question to whoever dispatched you, who asks the owners; never pick. Framing is the look,
  the placement, the order and the shape per width; words are approved by the voice pass and the
  reviewer, never asked (L-C-02). (UF-112) Use: no component.

## 16. Accessibility: every screen, for everyone (13)

An owner's standing rule (Justin, 2026-12-23, vivreal-hq P-accessible): every portal and admin screen,
customer site, template, help page and vivreal.io page keeps these from its first draft. The measure is
WCAG 2.2, levels A and AA. Where a rule asks more (44px, one `h1`, no skipped heading, stillness under
reduced motion, a Send button that is never grey) it is our own: report a miss by its ACC id, never as a
WCAG failure.

- **ACC-1. A scan with no new violation, in every state:** axe-core with the tags `wcag2a`, `wcag2aa`,
  `wcag21a`, `wcag21aa` and `wcag22aa`, plus the rules `heading-order`, `landmark-one-main`,
  `page-has-heading-one`, `skip-link` and `aria-dialog-name` (those tags leave them out), on each
  changed screen on a phone and a computer, and again with its menu open, its dialog open and its error
  showing. Read the `incomplete` list too: words over a picture land there. A violation the base shows too is listed in the
  PR with the base's result and gets its own item, unless the change already touches its part. A clean
  scan finds only part of it: ACC-2 to ACC-13 are checked by hand as well. Until the shared scan tool
  exists, inject `axe-core/axe.min.js` from the portal's `node_modules`.
- **ACC-2. Words stand out:** 4.5 to 1 against what is really behind them, 3 to 1 for large words
  (24px, or 18.66px bold), for a border or icon that carries meaning, a field's edge and a focus ring.
  Logos, decoration and switched-off controls are exempt: never recolour a customer's logo to pass.
  Colour is never the only sign of a state, an error or a link. The colour comes from the contrast helper
  (engine `src/lib/contrast.ts`; in the portal, the text tokens), never a raw brand colour or an opacity.
  The ones that slipped: a small red error line, a footer credit, a half-transparent grey, a small
  brand-blue label.
- **ACC-3. A keyboard does everything:** every control is reached in an order that makes sense, shows a
  ring that no sticky bar covers, and works with the keys its kind uses (Enter for a link, Enter or Space
  for a button, arrows inside a radio group). What a drag or a swipe does, a button does too. A phone
  menu, sheet or dialog that covers the page takes the focus, keeps Tab inside it, closes on Escape and
  gives the focus back to its opener; a small dropdown is no trap. Use the shared dialog shell (engine
  `src/chrome/dialogShell.ts`; in the portal, the sheets and dialogs of SHEET-2). Safari's Tab key skips
  links, so a focus loop that watches only its first and last stop leaks there: prove a menu or window in
  WebKit with real key presses, since Chromium and jsdom both passed the leak. The loop's last stop is
  the last control a person can reach, and a panel that turns `inert` hands its focus on first, with
  `preventScroll`. An `overflow-hidden` parent cuts a focus ring off, so measure the ring's pixels; the
  class being there proves nothing.
- **ACC-4. A field says what it is:** a visible label tied to it, and the right `autocomplete` value on
  every box about the person typing (name, company, job title, email, phone, address, birthday, card,
  user name, password), never on a box about someone else (an owner typing a customer's email). Paste and
  password managers always work. No scan reports a missing one.
- **ACC-5. A mistake is explained:** the message is in words beside its field, tied to it
  (`aria-invalid`, `aria-describedby`) and announced; sending an unfinished form names what is missing
  and moves to the first. A Send button is never greyed out without saying why. A result is announced too
  (saved, added to cart, 3 results), and the message never needs the focus; when the pressed control goes
  away, the focus goes to a named place, never back to the top of the page.
- **ACC-6. Movement can be stopped:** movement that starts by itself, runs beside other content and lasts
  over 5 seconds (a scrolling line, a turning badge, a background video, a slider that advances itself)
  has a visible pause button. Loading signs are exempt. It also stands still under reduced motion; that
  setting alone is not enough.
- **ACC-7. Lists stay lists:** a `ul` or `ol` holds only `li`, a `dl` only its terms and answers (a `div`
  may group one pair). A `ul` or `ol` takes no role that stops it being a list (`region`, `group`).
  `role="list"` is right where the bullets are hidden, since some browsers then stop calling it a list,
  and a `listbox` holds `option`s. A slider's region role goes on a wrapper. Check the drawn list, not
  the JSX: a wrapper that animates each child (the engine's `ScrollReveal`) puts a `div` between `ul`
  and `li`.
- **ACC-8. A label goes on something that can carry it:** `aria-label` on a control, a link, a dialog, an
  image role or a named region, never on a plain `div` or `span` (a star rating is `role="img"`). A control
  says its state as well as its name (`aria-expanded`, `aria-pressed`, `aria-current`).
- **ACC-9. One main area, one title:** each page has one `main`, a skip link first ("Skip to content";
  the portal's "Skip to main content" is fine), one `h1`, and no heading level skipped on the way down.
  On a customer site Vivreal_Templates draws the `main` from the deploy that carries engine 1.111.0:
  never add one in the engine, and on an older deployed line leave the one an engine page has. A
  `<header>` inside `<main>` is no banner and becomes a second one when the `<main>` goes, so read the
  landmarks again after moving either.
- **ACC-10. Targets:** PH-5's 44px box for every control. Two exceptions: a link inside a sentence, and a
  row of slide dots, each a small dot inside a 32px button up to 9 dots and a 24px one from 10, so the
  row stays short at 320px. 24px is WCAG's floor (2.5.8) and is used nowhere else. A bigger target keeps
  its look with padding and an equal negative margin; measure its row at 320px with the longest list.
- **ACC-11. A box that scrolls can be scrolled by keyboard:** a box that holds nothing Tab can reach (a
  wide table, a long text, a row of pictures) gets `tabIndex={0}`, a role, a name and a ring. A box that
  holds a link or a control needs none, so a menu, or a sheet's body with a control in it, is not made a
  stop of its own; a sheet's body that holds only long text is. Chrome
  makes a scrolling box a keyboard stop by itself and Safari does not, so a pass in Chromium proves
  nothing; `tabIndex={-1}` is not a stop.
- **ACC-12. It survives zoom:** at 320px wide (a computer page at 400%) the page never scrolls sideways
  and nothing is cut; only a wide table, a map or an approved swipe gallery scrolls, inside its own box
  (ACC-11). Zoom is never blocked (the portal still blocks it, `src/app/layout.tsx:70`, v0.49.2: a known
  fault with its own item). Wider letter, word and line spacing cuts no words.
- **ACC-13. Pictures and video say what they show:** a picture that carries meaning has a short
  description and a decorative one an empty `alt`, never a file name; every screen that takes a picture
  asks for the description ("Describe the photo"); a video whose sound matters has captions, sounds
  included; a silent video that shows something has the same steps in words beside it; in a video with
  sound, what only the picture shows is said in the sound too.

**In order.** A slider: a named region on a wrapper, a real list inside, back and next buttons, dots
that mark the current one (`aria-current`), hidden slides `inert`, and a pause button if it moves by
itself. A dialog: the shared shell, a name from its title, focus in, Tab kept inside, Escape, focus
back. A form: a label and `autocomplete` on each box, a Send that can be pressed, each wrong box marked
and told in words, the focus on the first of them, the result announced.

**Never** add an accessibility overlay or widget, and never write that a page is "compliant" or
"certified" in any copy: say what is done. A legal question goes to an owner, for a lawyer.

## Gaps: no shared component yet; do not hand-roll; ask

- **G2, a shared searchable select** (SEL-3). The owners want one, for lists over about fifteen: a
  bottom sheet with a search box on a phone, a dropdown with search on a computer. Built in release C
  as `SearchableSelect` (single pick; multi pick waits for its first caller), live since 2026-11-24 in portal v0.47.0 (`origin/stable` `429e1b00`). Three
  hand versions existed before it (`src/components/Universal/StateSelect/index.tsx`,
  `src/components/Sites/Studio/LeftRail/ContentSourceSelect.tsx`, the business time zone row), and
  `select.tsx` documents the Studio delivery time zone as the one browser select left on purpose
  until this exists. At release D's head `2d2eb5f1` none is left (F529): the hand versions are on it,
  and the delivery editor shows the business zone with no picker, so that note in `select.tsx` is
  out of date.
- **G3, a card header of fixed lines** (CARD-2, CARD-3). Nothing draws "the same number of item
  lines, then and n more" as one piece, and the product card hand-writes the tile.
- **G4, a sheet and dialog header with a help slot and a two-line title** (HELP-1, TITLE-1). Built in
  release C as `SheetHeader` (F602: Back, title, help, one action, Close; a `dialog` and a `panel`
  frame), moved onto nine sheets, live since 2026-11-24 in portal v0.47.0 (`origin/stable` `429e1b00`), where `sheet-title-row.ts` is gone.
  At `9974e41b` it was a list of class constants (`sheet-title-row.ts`) applied by hand in three files
  (`MobileEditSheet.tsx`, Add a page, `MediaPicker`); `FullScreenDialog`, `StepDialog`,
  `BusinessDialogShell`, `UI/dialog` and `UI/bottom-sheet` had no help slot and cut their titles
  at one line; check each at the deployed line before you rely on it. Add a page is on it at release
  D's head `2d2eb5f1` (F194).
- **G5, a shared, counted scroll lock** (PERF-1). Two hand copies exist.
- **G6, a long sheet that is safe by default** (SHEET-1). `pinned` is opt-in and `UI/dialog` scrolls
  its whole box, and no test catches a new sheet that scrolls its title away. Pass `pinned`.
- **One component for the task window's two shapes** (SHEET-2, from the 2026-11-19 answers). Compose
  `BottomSheet` and `Sheet side="right"` the way the order view does.
- **A capped, centred width for forms and settings** (PAGE-5, from the 2026-11-19 answers).
- **G9, a shared disclosure outside Studio** (FORM-11; release D L-D-25, backlog F943).
  `src/components/UI/accordion.tsx` and `UI/collapsible.tsx` are unstyled defaults with no users;
  Studio's `EditorGroup` is the styled one (a 56px summary row, a native disclosure, its content kept
  mounted). Until F943 builds the primitive in `src/components/UI`, a new disclosure copies
  `EditorGroup`'s pattern, never an outline `Button` in a bordered wrapper.

**Settled, not missing:** G1, tabs: `SectionSwitcher` is the component, `UI/tabs.tsx` is dead, and
Campaigns' hand tabs move onto it (TAB-1, TAB-4). G7, the support icon: keep the headphones
(COPY-4). G8, the bare-control count: nothing is left to count since release D's F529-15 (FORM-1) (ships in release D; live once that step's deploy is proven). Which screens froze:
no other is known, so every save path is checked (PERF-4).
