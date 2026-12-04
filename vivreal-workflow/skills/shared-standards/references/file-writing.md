# File writing: two silent traps

The detail behind `shared-standards` "File writing reliability" (moved here verbatim in the release D
skills update).

## Bash heredocs decode backslash escapes, even quoted
The trap that actually bites here is silent, not a syntax error. In the Bash tool a quoted
heredoc (`<<'EOF'`) still collapses a doubled backslash to a single one, and the target
language then runs its own escape processing on what is left. A JS character class written
`[^"'\\s<>)]` arrived as `[^"'\s<>)]` and excluded the LETTER s; a Python `\\b` became a
backspace byte inside a regex, so a guard matched a control character and passed for the wrong
reason. Neither failed loudly.

**Fix:** never write a backslash escape in a heredoc. Use the Write tool (it does not decode),
or build the character in code (`String.fromCharCode(92)`, `chr(92)`), or use bracket forms that
need no backslash (`[.]`, `[?]`, an explicit character set instead of `\s`). Then read the written
bytes back. A heredoc whose body holds an apostrophe or a triple-quoted string can also end in
`unexpected EOF`; the same fix applies.

## JS `String.replace` expands `$` patterns in the new text
In an edit script, `text.replace(old, next)` with a string `next` turns `$&` into the match,
`` $` `` into all the text before it, `$'` into all the text after it and `$$` into one `$` (measured
on node, 2026-11-17; `replaceAll` too, and a regex `old` adds `$1` and `$<name>`). New text holding a
`$` (a shell line, a price) can duplicate half the file, and the script still exits 0 (release B,
L-B-13). **Fix:** `text.replace(old, () => next)`, whose return goes in as is, or slice on an
`indexOf` checked to occur exactly once; then read the bytes back. Python's `re.sub` has the same
trap with a backslash in its replacement (`\1`, `\g<name>`): pass it a function too.
