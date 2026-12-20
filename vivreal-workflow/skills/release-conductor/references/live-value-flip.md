# Live-value flip: the recipe

The steps behind `release-conductor` section 10, which says when a flip is allowed. Nothing to
install: the lint and its tests have no dependencies.

```bash
export MSYS_NO_PATHCONV=1
W="$VIVREAL_REPOS/_wt/hq-live-values"
test -e "$W/.git" || git -C "$VIVREAL_REPOS/_wt/hq-main" worktree add --detach "$W" origin/main
# One chain: a dirty worktree stops it here, before the checkout can carry the edit along.
test -z "$(git -C "$W" status --porcelain)" && cd "$W" && GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never timeout 300 git fetch origin && git checkout --detach origin/main
# Edit the ONE line of that key inside the live-values markers, keeping `- <key>: <value> | <source>`.
npm run standards:lint
node --test "packages/fleet-ops/standards-lint/test/**/*.test.js"
git diff --numstat origin/main
```

**The worktree starts clean.** The `status --porcelain` chain exits non-zero when `$W` holds any
change, and also when its `git fetch` or its `git checkout` fails. Tell which by running
`git -C "$W" status --porcelain` on its own:
- **It prints anything:** the worktree is dirty (another session's flip in flight, or a STOP that
  was never restored). STOP there, leave the file alone (P-shared-checkout), and tell the owner what
  it printed.
- **It prints nothing:** the fetch or the checkout failed. Read that command's own error (no
  network, or a lock another git process holds, which you wait out and never delete), then run the
  chain again; never edit until it exits 0.

The last command must print exactly one line, `1<TAB>1<TAB>docs/standards/live-values.md`.
**STOP on a non-zero exit or any other diff output, and do not commit:** tell the owner which check
failed. This session keeps the new value meanwhile. Then restore the file you edited,
`git -C "$W" checkout -- docs/standards/live-values.md`, and confirm `git -C "$W" status --porcelain`
prints nothing, so the kept worktree does not block the next flip; only the session that made the
edit restores it (P-shared-checkout). Otherwise commit with the subject
`live-values: <key> <new value>` and the body `Owner: "<exact words>", <Justin|Hunter>, <ISO time>`,
push with `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never timeout 590 git push origin HEAD:main`, and prove it:
`GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never timeout 60 git ls-remote origin refs/heads/main` equals
`git rev-parse HEAD`. A rejected push: fetch, check out `origin/main` again, re-apply the line,
re-run the three checks, never force. The standards-lint workflow then runs on the push; a red run
is reverted by the same recipe. No `npm test` and no `npm ci`: a one-line edit inside the live
block can change only what the lint checks (P-one-suite), and the three checks take seconds, so
they hold no heavy-run slot.
