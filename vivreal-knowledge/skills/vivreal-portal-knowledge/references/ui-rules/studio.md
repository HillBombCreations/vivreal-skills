# Portal UI rules: Studio panels and pickers

Part of the owners' UI rules, split by kind of screen (index: `../ui-rules.md`). Read `core.md`
first: it holds the rules every screen keeps, the paths every "Use" below is read from, the
framing rule and the gaps list.

## 13. Studio panels and pickers (6)

- **ST-1. Essentials first:** the words and pictures an owner came to change at the top, exact sizes
  and positions at the bottom, collapsed. (UF-066) Use: Studio's disclosure rows
  (`src/components/Sites/Studio/LeftRail/disclosure/`; `EditorFineTuning.tsx` is the collapsed
  foot).
- **ST-2. A photo and its controls stack in one column at every width;** never a panel split in half.
  (UF-023, UF-067) Use: `src/components/Sites/Studio/LeftRail/disclosure/PhotoField.tsx`.
- **ST-3. A new picker entry looks exactly like the existing ones** (card, preview, name, description,
  grouping), and pickers can filter. (UF-005, UF-009, UF-017, UF-085) Use:
  `src/components/Sites/Studio/LeftRail/BlockPalette.tsx` and `disclosure/LayoutPickerView.tsx`.
- **ST-4. Hide the plumbing and leave nothing unreachable:** make the list a section needs, show what
  is unpublished, and give every stored setting a control. (UF-013, UF-014, UF-041, UF-081, UF-086,
  A-10) Use: no shared component.
- **ST-5. On a phone a tap on a section opens its editor.** (UF-071) Use: `MobileEditSheet.tsx`.
- **ST-6. A Studio setting shows in the preview exactly as on the live site.** (UF-070, UF-075,
  UF-093, UF-102) Use: Studio's preview (`LivePreview.tsx`, `PreviewSeam.tsx`).
- **Release D's Studio sizes** (pending: ships in release D with step D14; live once that step's deploy is proven): the page tree's part switch is the shared `Switch` at its own 44px
  target, never shrunk by a class (F817, `PageStructureTree.tsx`); the media picker counts its
  columns by the sheet's width, a container query, so the usage line under each tile is never cut
  (F818, `src/components/Universal/MediaPicker/MediaGrid.tsx`).
