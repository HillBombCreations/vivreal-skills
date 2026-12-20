# Portal UI rules: dialogs and sheets

Part of the owners' UI rules, split by kind of screen (index: `../ui-rules.md`). Read `core.md`
first: it holds the rules every screen keeps, the paths every "Use" below is read from, the
framing rule and the gaps list.

## 2. Dialogs and sheets (7)

- **SHEET-1. A sheet that can outgrow the screen pins its title and its action and scrolls only its
  body.** Never a scroller with no height inside a max-height column. (UF-057, UF-089) Use:
  `BottomSheetContent pinned` with one `BottomSheetBody` (`src/components/UI/bottom-sheet.tsx`);
  `pinned` is off by default, so pass it (gap G6). References: the order view
  (`src/components/Integrations/Pages/Stripe/Dialogs/ViewOrderDialog/index.tsx`) and the Add stock
  sheet (`src/components/Integrations/Pages/Stripe/Components/RestockSheet.tsx`).
- **SHEET-2. Every task window is a bottom sheet on a phone and a right-side sheet on a computer,**
  everywhere, the remaining centred task dialogs included; only a short yes or no confirm may stay a
  small centred dialog (owners, 2026-11-19). (UF-033, UF-034, UF-065, UF-089, A-03) Use:
  `BottomSheet` below `md` and `Sheet side="right"` from `md` (`src/components/UI/sheet.tsx`),
  chosen with `useIsMobile` (`src/hooks/use-mobile.tsx`), composed as the order view and the Add
  stock sheet compose them; a confirm uses `ConfirmDiscardDialog` or `src/components/UI/dialog.tsx`.
  Gap: no one shared component wraps both shapes; compose the two primitives, and ask before
  building a wrapper. **Named exception** (QA-2, Justin 2026-11-25T16:01:00Z; F194): Add a page on a
  computer is a wide two-pane window with its live preview (`Dialog`,
  `src/components/Sites/PageBuilder/AddPageDialog.tsx`); on a phone it is a bottom sheet in two views.
- **SHEET-3. One close per sheet, 44px, on the title row.** (UF-053, UF-110) Use:
  `SheetHeader`'s Close (`src/components/UI/sheet-header.tsx`) in a sheet; `PageBoard`'s
  `trailing` slot on a page that works like a sheet.
- **SHEET-4. A nested view opens at its own top,** never at the scroll height of the view it came
  from. (UF-068) Use: no shared component; reset the scroller on open and test it.
- **SHEET-5. A sheet that edits something visible shows it changing:** it opens or scrolls the
  preview to the part being edited, as the other pieces do. (UF-073, UF-074, UF-093, UF-102) Use:
  Studio's preview (`src/components/Sites/Studio/LivePreview.tsx`, `PreviewCartParts.tsx`) and the
  phone sheet that keeps it visible at half height (`src/components/Sites/Studio/MobileEditSheet.tsx`).
- **SHEET-6. Nothing floats over the content it describes or over the main button;** every overlay is
  portaled to the body. (UF-022, A-05, A-06) Use: the Radix primitives in `src/components/UI/`
  (they portal); anything else through `createPortal(..., document.body)`.
- **SHEET-7. Every sheet and blade insets its content from its side edges:** 16px on a phone, 24px on
  a computer, the page shell's gutter, measured as the content's inset from the sheet's edge (owner,
  2026-11-30, release D walk OWNER-1, L-D-21: Studio's Add a page blade ran its content to its edges).
  Use: no shared constant; pad the sheet's body and measure it at 390 and 1440.
- **One header per view in a Studio panel** (F548, `design-nested-menus-delta.md` D-2, with HELP-3
  and SHEET-4): a view nested inside a panel names itself in the panel's one header, with a Back that
  walks one view, through `usePanelViewHeading`; never a back row of its own under that header.
