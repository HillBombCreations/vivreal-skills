# Portal UI rules: customer sites

Part of the owners' UI rules, split by kind of screen (index: `../ui-rules.md`). Read `core.md`
first: it holds the rules every screen keeps, the paths every "Use" below is read from, the
framing rule and the gaps list.

## 15. Customer sites: the UI floor (9)

The floor every customer-site kit and every renderer part clears before an owner sees it (release D,
L-D-19: an owner found seven defects on a new kit that no builder or check had caught; L-D-36 widened
UI-F1). The authority on each check's measure and its control is Vivreal_Site_Migrator
`docs/projects/industry-example-site-templates/PAGE-1TO1-PLAYBOOK.md` 5c (read at `1eeaa91e`).
Measured on a hydrated page served by Templates, never a static harness file, on every page of the
kit (the booking page and every page outside the menu included) at 320, 360, 390, 768, 1024, 1280 and
1440 with scrollbars shown. Each check has a control that must fail; a check with nothing to measure
is N/A, never a pass; **a fail is a DEFECT.**
- **UI-F1. No horizontal scroll at any width:** the page, and every row of controls. A row of chips,
  pills or tabs that does not fit shows what fits plus a More control, or a sheet on a phone; never a
  sideways scroll and never a wrap into a tall stack (L-D-36: a catalog chip rail scrolled sideways
  while the page-level check passed).
- **UI-F2. The header spans the page,** and its row uses the whole width.
- **UI-F3. Every control works by a real click** (the phone menu opens, closes, and closes on Escape
  and on navigation).
- **UI-F4. An indicator sits at least 8px from its label.**
- **UI-F5. A visitor always knows which page they are on:** `aria-current` on the menu link and a
  visible page heading, on a page outside the menu too.
- **UI-F6. Grid rows align** within 2px, unless the owners approved a stagger shown at GATE-1.
- **UI-F7. Accordion items breathe:** 16px vertical padding, the icon 12px inside the border, a 44px
  row.
- **UI-F8. Every form field shows its outline,** at least 3:1 against its ground; a kit stores a real
  border colour, since Templates can define `--border` as a non-colour.
- **UI-F9. Every page of the kit keeps the accessibility rules** (core, section 16, ACC-1 to ACC-13), in
  the kit's own colours, with its menu open and its form's error showing. The playbook's 5c does not hold
  this row: the measure is section 16. Control: take the label off one field and the scan must fail.

Who measures: `vivreal-site-migrator:component-builder` on its own demo, then `page-confirm` and
`vivreal-product:template-critic`; a check across live sites samples them (L-D-39).
