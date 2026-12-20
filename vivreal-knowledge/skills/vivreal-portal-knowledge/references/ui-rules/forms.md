# Portal UI rules: forms and selects

Part of the owners' UI rules, split by kind of screen (index: `../ui-rules.md`). Read `core.md`
first: it holds the rules every screen keeps, the paths every "Use" below is read from, the
framing rule and the gaps list.

## 5. Forms: shared controls only (11)

- **FORM-1. Every control is the `src/components/UI` primitive:** `Input`, `Textarea`, `Select`,
  `Checkbox`, `RadioGroup`, `Switch`, `SegmentedControl`, or a field piece (`ColorField`,
  `TimeField`, `DateField`, `MoneyField`, `SearchField`, `SliderField`, `SearchableSelect`). Never a
  bare `<input>`, `<select>` or `<textarea>`. (UF-049, UF-091, UF-106) Guard:
  `tests/unit/lint/noNewBareFormControls.test.ts`. Since release D (F529-15) (ships in release D; live once that step's deploy is proven) no file has a pending
  number: any bare control outside its seven named `EXEMPT` controls fails, in any file, and ESLint's
  `no-restricted-syntax` refuses the same JSX in the editor and at commit. Nothing is left to count
  (G8). `noHandBuiltTwins.test.ts`: no `role="switch"` outside `UI/`; its `role="checkbox"` and
  `role="radio"` lists only shrink.
- **FORM-2. A field is one box:** 44px minimum, the 10px corner, `--border-strong`, 16px words, so a
  typed field and a picked one line up. (UF-049) Use: `src/components/UI/input.tsx`,
  `src/components/UI/select.tsx`. Guard: `tests/unit/lint/fieldBoxIsTheField.test.ts` (F529 8.3)
  fails any class on an `Input`, `Textarea` or `SelectTrigger` outside `UI/` that its allowlist
  (`tests/support/fieldGuards.ts`) does not hold, behind a condition too; placement and inline
  padding pass. Its list of overrides is empty since F529-15: never pass a height, corner, size,
  ring, border or fill.
- **FORM-3. Labels sit above their control,** the same for every field in a row, and the boxes stand
  level. (UF-023, UF-090) Use: `Field` (`src/components/UI/field.tsx`: the label, a hint, an
  error, the required mark and one control); `FieldGroup` for a set (a legend; `columns={2}` pairs
  the fields once the group itself is `pairFrom` px wide, 250 to 350, a container query, never the
  screen); every field name is `FieldLabel`, 13px and dark (guard `fieldLabelIsDark.test.ts`, whose
  frozen list only goes down).
- **FORM-4. Essentials first, then inputs, then toggles:** the most-used settings go at the top even
  when one is a toggle, and within the rest inputs come before toggles (owners, 2026-11-19). An
  input that belongs to a toggle sits under that toggle. Sweep every Studio panel the change
  touches. (UF-104) Use: Studio's panel order (ST-1); no other shared component.
- **FORM-5. A field the owner does not need is removed, never marked "don't fill this";** its value
  stays as hidden data when something reads it. (UF-062, UF-077) Use: no component (a removal).
- **FORM-6. A quick amount shows the plain number it adds and previews the result.** (UF-099) Use:
  the Add stock sheet (`RestockSheet.tsx`).
- **FORM-7. An unticked checkbox is drawn in `--border-strong`.** (UF-107) Use:
  `src/components/UI/checkbox.tsx`.
- **FORM-8. State is visible:** a saved panel says so until a value changes, and a hidden refusal or
  an active filter says it happened. (UF-012, UF-013, UF-014, UF-016, UF-018, UF-064, UF-094, A-02)
  Use: the cart settings save button that reads "Saved"
  (`src/components/Sites/Studio/LeftRail/chrome/CartSettingsEditor.tsx`); `StateChip` for a state
  word. Studio's one before-Save sentence, beside Save only, reads "Not saved. Press Save to put these
  changes on your site.", and "Not saved. Only you can see this." for a site not on the web (F755,
  `src/components/Sites/Studio/SaveBar.tsx`).
- **FORM-9. No unsaved-changes warning when nothing changed.** (UF-039) Use: `ConfirmDiscardDialog`
  (`src/components/Universal/ConfirmDiscardDialog/index.tsx`), raised only on a real difference.
- **FORM-10. A checkbox, radio or switch is centred on the first line of its label, within 2px,** its
  label wrapping beside it, never under it, measured centre to centre (owner, 2026-11-30, release D
  walk OWNER-2, L-D-21). Use: `FieldRow` (`field.tsx`: one label row, the whole row a 44px target,
  the control centred on the first line by `IconLine`'s technique).
- **FORM-11. A bordered control never sits inside a bordered, rounded, clipped wrapper,** and a
  show-or-hide section is one box with one border and FORM-2's 10px corner, its trigger a quiet row,
  never an outline `Button` (owner, 2026-11-30, release D walk OWNER-3, L-D-25: the Create site
  blade's "Add contact details" drew a dark border on its sides and none at its corners, its
  wrapper's `overflow-hidden` clipping the button's). Use: Studio's `EditorGroup`
  (`src/components/Sites/Studio/LeftRail/disclosure/EditorGroup.tsx`); outside Studio, gap G9.

## 6. Selects and dropdowns (5)

- **SEL-1. One select: `UI/select`.** Never the browser's own select. (UF-007, UF-049, UF-091) Use:
  `src/components/UI/select.tsx`; guard `tests/unit/components/UI/selectTriggerIsTheField.test.ts`.
- **SEL-2. The trigger is the field box and the menu takes the control's corner:** 44px rows at 16px,
  the tick at the trailing edge. Never pass a class that changes the corner, the height or the text
  size. (UF-049) Use: `select.tsx`.
- **SEL-3. Pick the control by the count:** two or three choices are a `SegmentedControl` (a form
  control, never page navigation), an either-or is a `Switch`, up to about fifteen is the select,
  and a longer list needs search: one shared searchable select, a bottom sheet with a search box on
  a phone and a dropdown with search on a computer (owners, 2026-11-19). (UF-007) Use:
  `src/components/UI/segmented-control.tsx`, `src/components/UI/switch.tsx`, `select.tsx`, and for a
  long list `SearchableSelect` (`src/components/UI/searchable-select.tsx`, release C F601, single pick
  only; Content source moved onto it; live since 2026-11-24 in portal v0.47.0 (`origin/stable` `429e1b00`)). At release D's head `2d2eb5f1` no hand version
  is left (F529, F548): `StateSelect`, the business time zone row (`BusinessTimeZoneRow.tsx`), the page
  pickers (`PagePick`, `PageLinkSelect`, `LinkPicker`), `CollectionBindingEditor`, `CopyPageDialog`,
  the variant types and the calendar's new event are on it, and `ContentSourceSelect` is gone. Never
  add a hand version.
- **SEL-4. An important action is never the last option in a dropdown;** it gets its own visible
  button. (UF-080) Use: Studio's page picker
  (`src/components/Sites/Studio/LeftRail/PageSelector.tsx`) is the pattern.
- **SEL-5. Every select and view switch is fully styled, with a pointer cursor.** (UF-045, UF-113)
  Use: `select.tsx`; `SectionSwitcher` for a view switch. The base layer gives every enabled button
  the pointer, so never strip it.
- **Two short selects that belong together** (Show and Sort by) share one row on a phone, half the
  width each, when they fit at 390: PAGE-9 under Page layouts.
