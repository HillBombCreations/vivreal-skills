# Portal UI rules: index

The owners' UI corrections to the portal, each written as a standing rule with the shared component
that does it right (release B, L-B-46; the record is vivreal-hq `docs/standards/portal-ui-feedback.md`).
They are split into an always-read core and one topic file per kind of screen (process tune-up
design section 4, review-1 B-12), all in `references/ui-rules/`:

| File | Sections | Read it when |
|---|---|---|
| `ui-rules/core.md` | the framing, paths and words rules; 3 Help marks and header rows; 4 Titles and long words; 7 Tabs and section switching; 8 Page layouts; 9 Performance and freezes; 11 Phone first; 12 Copy; 14 How UI work is done; 16 Accessibility; the gaps | always, before any UI work |
| `ui-rules/cards-and-posts.md` | 1 Cards: products and orders; 10 Social post previews | a card or a list of cards, a product or an order, a social post |
| `ui-rules/sheets.md` | 2 Dialogs and sheets | a sheet, a dialog, a blade, a view nested in a Studio panel |
| `ui-rules/forms.md` | 5 Forms: shared controls only; 6 Selects and dropdowns | a field, a control, a select or filter, a settings form |
| `ui-rules/studio.md` | 13 Studio panels and pickers | a Studio panel, picker or preview |
| `ui-rules/customer-sites.md` | 15 Customer sites: the UI floor | a customer-site kit or a renderer part |

Who reads what:
- A builder or a walker reads the core and the topic file for every kind of screen its rows touch;
  its brief names them.
- The designer and the reviewer read every ui-rules file: the core and all five topics.
- A rule is cited by its id (PAGE-3, TITLE-6) or its section number; neither changed with the split.

The completeness guard: `scripts/check-definitions.mjs` rule 18 (`ui-rules-split`) fails when a rule
of this file as it stood before the split (vivreal-skills `8aaee03`) is missing from `ui-rules/`, or
when a rule is defined in two places there.
