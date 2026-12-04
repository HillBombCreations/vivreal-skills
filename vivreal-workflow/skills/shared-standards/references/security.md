# Security non-negotiables (OWASP-aware)

The detail behind `shared-standards` "Security non-negotiables" (moved here verbatim in the release D
skills update, with its two lessons added at the end). Read it before touching CSP, cookies, CSRF,
security headers, a webhook receiver, a URL guard or an OAuth URL, and before any AWS CLI command,
AWS or Amplify read, environment variable or secret.

- CSRF: double-submit cookie on all state-changing proxy routes (`src/lib/csrf/`)
- Rate limiting: `src/proxy.ts` on auth endpoints (10 attempts / 15 min / IP) and the public demo-claim routes (`claim/verify` 30 / `claim/complete` 10 per 15 min per IP)
- Visitor IP in public edge routes: read `CloudFront-Viewer-Address` (strip the trailing `:port`), fall back to `X-Forwarded-For` only when absent, **never** `x-real-ip` (CloudFront strips it), see `api/proxy/claim/_shared.ts`, `outreach/book/_forward.ts`, `outreach/studio-demo/visit`
- `src/proxy.ts` short-circuits ALL `/api/proxy/` matcher paths right after rate limiting, the proactive `active_ctx` refresh must never run on a proxy request, because rewriting `active_ctx` mid-flight desyncs the CSRF token (it's `HMAC(CTX_SECRET, 'csrf:' + active_ctx)`). Don't add a proxy POST path to the matcher expecting refresh behavior there, that's the csrf-desync class of bug.
- HSTS, CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy in `next.config.ts`, don't break them
- Cookies: `secure: true` forced in production
- Never log secrets. Never echo JWT contents in errors.
- **Never read a whole environment map or a whole secret.** Three credential exposures in one
  night came from exactly that: an ordinary `get-secret-value` or a `get-function-configuration`
  prints every key at once, into a transcript, for the sake of one value. Ask for the single key
  (`--query SecretString` piped into a parser that emits one field, `--query
  'Environment.Variables.THE_ONE_KEY'`), and never widen it "just to see what is in there".
- **Never print secrets from a routine AWS read.** `aws amplify get-app` / `get-branch` /
  `list-branches` / `list-apps`, `aws lambda get-function-configuration` / `get-function`,
  `aws secretsmanager get-secret-value` and `aws ssm get-parameter --with-decryption` all print env
  or secret VALUES by default. Never run one without a `--query` naming only the fields you need,
  and never print `environmentVariables` / `Environment.Variables` or Amplify's
  `basicAuthCredentials` (base64 `user:password`); for a key list ask for names only (`keys(Environment.Variables)`,
  `keys(app.environmentVariables)`). Every Bash-capable agent in vivreal-principal, vivreal-workflow, vivreal-infra and vivreal-ops
  carries this as a DON'T.
- **Never print any part of a secret's value, not even in a format or shape check** (release B,
  L-B-16). A check that classed an `@` in a password as an email address printed the rest of the
  password (2026-11-17). A shape check prints only key names and booleans: `typeof`, a length band
  (`length > 20`), a `startsWith` result, a count; never a slice, a mask with real characters, a
  regex match group or an error message that quotes the value. The same holds for a page that lists
  customers or credentials: read it by locator and named fields, never as whole-page text.
- **AWS commands name the agent profile.** When `VIVREAL_AGENT_PROFILES` is set (`printenv
  VIVREAL_AGENT_PROFILES` lists profile names, which are not secrets), the agent roles are live:
  every AWS CLI command names one of those profiles with `--profile <name>`, spelled out, the
  read-only one (its name ends `-ro`) unless the task writes infrastructure, and never any other
  profile. Never set, export or unset `AWS_PROFILE` or `AWS_DEFAULT_PROFILE` in a command, and never
  put credentials in one: each reaches the operator's own administrator access, and the
  vivreal-infra env guard hook refuses only a `--profile` outside the list, so for those forms this
  rule is the only net. An `AccessDenied` under an agent profile is the boundary working (it denies
  the secret-value reads above on purpose): report it, never retry under another profile. While the
  variable is unset (the roles not yet proven live), commands run as they did before.
- **Redact on the VALUE, not on the variable name.** A name-based allowlist missed 8 of 18 real
  leaks here, because the leaking fields were called `to`, `subject`, `admin` and `route`. Also
  **decode before you judge**: an unsubscribe token was base64 of the email address, so the
  address passed a redactor that only looked at plaintext. And check that no test is pinning the
  leak, because one was.
- **Shell default expansion prints the secret.** `${VAR:-something}` prints the VALUE when the
  variable is set, and it leaked a live token that way. Use `${VAR:+set}`, or a length plus a
  short prefix, when you need to know whether a credential is present.
- Validate redirect URLs against an allowlist (open redirect prevention)
- Output escape user data, never `dangerouslySetInnerHTML` user content
- Mongo injection: never pass raw user input as query operator keys
- **A verified signature proves ORIGIN. It says nothing about WHICH CUSTOMER.** This is the
  most expensive shape in a multi-tenant webhook receiver, and it looks completely secure.
  The pattern: one app secret is shared across every installed merchant, the HMAC covers the
  request BODY, and the receiver picks the tenant from a HEADER that sits outside the signed
  material. The signature check passes, and the routing decision it appears to have
  authorised was never signed by anything.

  Ask two separate questions of every signed inbound request:

  1. **Is this really from the provider?** That is what the signature answers.
  2. **Which of our customers is it about, and is THAT field inside the signed bytes?**
     If the tenant selector is a header, a query parameter, or anything the signature does
     not cover, then a (body, signature) pair that is legitimately valid can be replayed
     against a DIFFERENT tenant by changing the selector, and it will verify.

  What makes it worse rather than better: a per-tenant idempotency ledger. If the replay
  ledger is keyed inside the tenant database, the same delivery id re-pointed at another
  tenant finds a fresh ledger and is NOT deduplicated, so the one control that looks like it
  would stop a replay is scoped so that it cannot.

  Prefer, in order: derive the tenant from SIGNED content; or hold a per-tenant secret so
  the signature itself is tenant-specific; or key the idempotency ledger globally so a
  delivery id can be consumed exactly once across the whole fleet. Failing all three, say
  in the file that tenant selection is unauthenticated, so the next reader does not assume
  the signature covered it.
- **A local Turbopack `next build` writes env values, tokens included, into
  `.next/cache/turbopack/*.sst`.** Never grep or print that cache, and delete it before sharing a
  tree.
- **URL guards have two traps.** A host pattern built by joining strings into `new RegExp` loses
  its backslashes, so a dot matches any character; and `URL.hostname` keeps an IPv6 host's
  brackets, so a bare `::1` comparison never matches. Escape each joined part, and compare
  against the bracketed form.
- **Never string-replace a caller's value into an OAuth URL.** A caller-supplied `{shop}` replaced
  into an authorize URL once sent `client_id` and `client_secret` to an attacker's host. Validate
  the host against an allowlist and build the URL with the `URL` API.
- **No command prints a credential** (release D, L-D-46). A read-only audit assumed the campaigns
  account's role and printed the temporary session token into its transcript. Capture an
  `sts assume-role` answer straight into the environment with `--query` naming the three
  credential fields and `--output text`, read into variables that are exported and never echoed;
  never print its `Credentials` block, and never run a command that returns a credential (`sts
  assume-role`, `sts get-session-token`, `ecr get-login-password`, `codeartifact
  get-authorization-token`) with its default output.
- **A test harness never lets an error print request headers** (release D, L-D-49). A WebKit walk
  harness crashed in `route.fetch` on "Request context disposed", and Playwright's error printed the
  request's Cookie header, with a demo login's refresh token, into a log and a transcript; the owners
  had every session of that login signed out. Wrap `route.fetch`, request logging and any error a
  request can raise in a redactor that drops the `Cookie`, `Set-Cookie` and `Authorization`
  headers and any field whose name holds `token`, before anything is logged or thrown.
