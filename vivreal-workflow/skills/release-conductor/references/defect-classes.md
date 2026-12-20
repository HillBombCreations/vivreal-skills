# Defect classes the walks found: the standing list

The families of defects earlier local walks found after every suite and review had passed (process
tune-up design section 3, W3). Two steps read this list before a walk stretch presses anything:

1. **The batch review's defect-class pass.** Every review brief for a batch that will be walked
   names this file; the reviewer walks each class below over the diff and reports, per class, the
   changed code it applies to and whether the guard holds, or "no changed code in this class".
2. **The pre-hunt** (release-conductor section 5, L-E-36). The read-only researcher reads the
   stretch's rows against the walked head with this list and the families the walk has found so far.

Each class says what went wrong, what to read for in the diff, and what the walk row must check.
A family a walk finds that is not here joins the list in the session it is found
(P-lessons-as-we-go), with its lesson id and the same three columns.

| Class | What went wrong | Read the diff for | The walk row checks |
|---|---|---|---|
| **Focus outcomes** (release E, L-E-31) | Focus fell to the page in five shapes: a control disabled by its own request (no busy state); a done save clearing a dirty flag so the pressed Save disabled; a control that unmounts after its action (a tier switch, Studio remounting after a put back); a full-screen layer drawn in place of its opener; a dialog closing back to a control that has since disabled | Every pressed control has a defined focus outcome in flight, after success and after failure: busy (never disabled) while its own request runs; after a success that disables or removes it, a hand-off to a named control; a layer never replaces its opener; a closing dialog whose return target is disabled or gone falls back to a named control; a remount carries a pending hand-off. Each `vivreal/no-disabled-while-busy` exemption's `post-success:` reason read against the code | Where focus sits in flight, after success and after close, in Chromium, WebKit and Firefox |
| **Every container** (release E, L-E-32) | A shared select change broke words mid-name (`overflow-wrap:anywhere`), and a wider select squeezed its row's Address box to 48 px on Studio's computer rail; the test measured a 320 px box, not the real row | A change to a shared control is measured in every real container that mounts it (Studio's computer rail, 300 to 340 px, is narrower than the 390 phone panel); layout responds to the container (container queries); text wraps only between words | Each layout expectation derived from the measured row width in that container, never the viewport |
| **JSON round trip** (release E, L-E-33) | A switch's "on" stored as `undefined` was dropped by JSON, so a carry lost the visitor's choice; storing `{}` instead made Studio's unsaved check, put-back offer and Changed marks report a change that was not there; a draft save never moved the unsaved baseline | Every state of a setting survives `JSON.parse(JSON.stringify(x))`; every equality used for unsaved, changed or put-back marks goes through one normalising snapshot (an empty config equals absent); a done save moves its baseline to exactly what it sent, only on success | Each state set, saved, reloaded and read back; no unsaved or Changed mark after a save with no edit |
| **WebKit focus** (release D, L-D-38) | WebKit and Firefox on macOS do not focus a button on click, so a list closed on `focusout` lost every Safari user's pick while Chromium passed it | Any close, commit or dismiss tied to `focusout`, `blur` or `relatedTarget`; any logic that assumes a click focuses its target | The click, focus, touch or keyboard row walked in a WebKit leg (and a Firefox on macOS leg where the behaviour is a platform convention), per P-walk-plan |
| **Long names** (release E, L-E-58) | A kit's two-text wordmark drew "Therapy" over every owner name; the renderer floor, blueprint hash and worker checks all passed, and only the picker build caught it | Any text drawn from an owner's or customer's own words (a business name, a product title, a person's name) in a logo, heading, chip or button, and the box it sits in | The longest real name in the walk's data, plus a long generated one, drawn at 320 and 390 and in the real container (with Every container) |
