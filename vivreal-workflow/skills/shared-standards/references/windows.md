# Windows traps

The detail behind `shared-standards` "Cross-platform note" (moved here verbatim in the release D
skills update, with its lessons added at the end). WSL steps are [wsl.md](wsl.md).

- **MSYS path mangling reaches further than the AWS CLI.** The known cases are an `aws` argument
  that starts with `/` coming back as a bogus `AccessDenied`, and a log group name (`/aws/lambda/...`,
  `/aws/amplify/...`) turned into a Windows path, so a log read answers "does not exist" or reads
  nothing (it bit a release B design review and a reviewer again on 2026-11-18). The case that is missed: **MSYS
  also rewrites a `/` INSIDE a `jq` expression**, and inside a `git show ref:path` argument, so
  `jq '.a/.b'` and `git show origin/main:file.md` both silently operate on a mangled string.
  A `git show` mangled this way fails loudly, but a mangled `jq` filter can simply select
  nothing and print `null`, which reads as "no such value" rather than as an error.
  **Export `MSYS_NO_PATHCONV=1` for the whole block**, not just for the `aws` line.
- **`core.autocrlf=true` makes content checks lie.** Git stores LF and checks out CRLF, so a
  raw-byte hash of a text file never equals its blob, a committed `dist` rebuilds as modified with
  no content change, and Python text mode rewrites paths on their way into git. Hash the output of
  `git show <ref>:<path>`, or normalise line ends first; pack from an `autocrlf=false` checkout.
- **The AWS CLI on Windows** reads a `file://` input as cp1252 unless `AWS_CLI_FILE_ENCODING=UTF-8`
  is set, and truncated JSON can still parse, so compare an item count with the pagination token
  before trusting a list.
- **PowerShell splits an unquoted comma argument.** `--flag=1,2,3` reaches the script as an array,
  not a string (a hold list once held nothing that way). Quote every argument that carries a comma.
- **Python on Windows under Git Bash** cannot open a Git Bash `/c/...` path (write the drive form,
  a letter and a colon, then forward slashes), and `python -` with no stdin waits at a prompt.
  Always feed it a file or a heredoc.
- **Git Bash also rewrites a `/`-style argument passed to node** (release D, L-D-22): a URL path
  such as `/shop/item` given to a node script arrives as a Windows path. Export `MSYS_NO_PATHCONV=1`
  for the block, as above.
- **Every process you start on Windows hides its console** (release D, L-D-20). The owner, 2026-11-30:
  "when the qa walker runs a bunch of termianl windows pop up while it runs". A detached launcher gives
  each child started without `windowsHide: true` its own console window. Every `spawn`, `execFile`,
  `execFileSync` and `fork` you write passes `windowsHide: true`; PowerShell starts with
  `-NoProfile -WindowStyle Hidden`; a `Start-Process` names `-WindowStyle Hidden`. The hq walk
  harness gains one shared spawn helper and a `hidden-audit` lint for this (backlog F936); until it
  lands, a row script or helper you write sets it itself.
