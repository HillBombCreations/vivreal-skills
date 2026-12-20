# Dependencies, lockfiles and the CI runner

The detail behind `shared-standards` "Dependencies, lockfiles and the CI runner" (moved here verbatim
in the release D skills update, with L-D-03 added at the end).

- **The runner and your machine do not agree about peer dependencies.** CI runs the
  `node-version` in each repo's own workflow on its deployed line: **node 20 or 22 (npm 10)**
  until that repo's runtime row ships, then **node 24 (npm 11)** (the nodejs24.x move, plan
  vivreal-hq `docs/projects/runtime-nodejs24/plan.md` on branch `docs/runtime-nodejs24-plan`);
  dev machines here run **node 22 (npm 11)**. npm 11 and npm 10 resolve peer
  dependencies differently, so **a lockfile written by npm 11 can be REFUSED by npm 10**.
  The consequence that matters: **`npm ci --dry-run` passing locally proves nothing about
  CI**, because it is npm 11 validating npm 11's own output. Verify against both runner
  majors instead, because until the runtime close the fleet's CI runs both:
  ```bash
  npx -y npm@10 ci --dry-run --ignore-scripts && npx -y npm@11 ci --dry-run --ignore-scripts
  ```
  `--ignore-scripts` is required, not optional: `npm ci --dry-run` installs nothing but still runs the root package's `prepare` script (`husky`, or a `tsc` build), which exits 127 on a clean checkout, so without the flag the gate fails for a reason that has nothing to do with the lockfile. The flag does not weaken the check: a `package.json` and lockfile out of sync still exits 1 (`EUSAGE`) under both npm 10 and npm 11.
  Treat that, not the local run, as the gate before pushing a lockfile change.
- **`npm install` on Windows writes a lockfile that `npm ci` REFUSES.** It prunes packages
  that other packages still require (the optional-dependency platform pruning is the usual
  trigger), producing a lockfile that is self-inconsistent rather than merely
  platform-specific. `npm install` is happy with it; `npm ci` refuses it outright, so the
  break lands in CI and in any build that uses `npm ci`. This **nearly took down all six
  customer site builds** in one session. After any `npm install` on Windows, check the
  lockfile diff for removed entries, and validate with the dry-run gate above before
  it leaves the machine.
- **A bare `npm view @hillbombcreations/<pkg>` against public npm answers a misleading E404.**
  The packages live on GitHub Packages; query through the scope registry with the token (in an
  agent's Bash the npm wrapper does this for `view`).
- **Switching a worktree's branch updates `package.json` and the lockfile, never `node_modules`.**
  Run `npm ci` after a checkout before trusting any version-mirror test.
- **A GitHub Actions billing refusal** is a completed, failed job with ZERO steps, whose logs
  expire. A job that has steps and fails is something else, and no runs at all is evidence of
  neither.
- **A suite that runs in one process can outgrow the runner's memory, and a hung test step has no
  log** (release C, L-C-34). EventHandler's deploy sat 34 minutes in "Test + coverage thresholds" with
  no log uploaded: one mocha process under c8 peaked at about 7.1 GB on a 7.9 GB runner (fixed by
  running 4 sequential shards of 3072 MB each, peak 3.4 GB). A repo whose CI suite runs in one process
  measures its peak memory against the runner when its test count grows (`/usr/bin/time -v` on Linux),
  and every deploy workflow's test step carries a `timeout-minutes`, so a hang fails instead of holding
  the deploy.
- **A packages 401 proves nothing until `npm` was the command word itself** (release D, L-D-03).
  The session hook defines `npm` and `npx` as Bash functions that run the token wrapper, and a
  function runs only where its name is the command word: after a `cd X &&` it does, but a program in
  front of it (`timeout 60 npm view`, `env`, `xargs`, `nice`, `bash -c '...'`) runs the npm
  binary with no token, and the call fails E401 even with a good token. A token was regenerated on
  that evidence (2026-11-25). Test it as `npm view @hillbombcreations/<pkg> version --userconfig
  <worktree>/.npmrc` after a `cd` into the worktree, and give it a deadline with the Bash tool's
  own timeout, never `timeout` in front of `npm`.
- **A PATH shim is tested only through a child `bash`, and a test call that could reach a real tool
  starts only in a throwaway tree** (release D, L-D-58). In the interactive Bash tool shell `npm` is
  that function, which beats any PATH entry, so a D12 npm shim's two REFUSE tests ran the Windows npm
  in a real worktree (its lockfile pruned and restored, its `node_modules` left partial). A child
  `bash` inherits no function (`bash -c "type npm"` reads the installed npm), so run the shim's tests
  there, from a scratch folder holding nothing the real tool could change. Calling a wrapper in the
  session itself: `vivreal-workflow:fleet-concurrency` (L-E-55).
