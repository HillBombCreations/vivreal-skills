// Run: node --test vivreal-workflow/hooks/routing-hooks.test.cjs
// REFUSE and ALLOW controls for dispatch-guard.cjs, and the inside/outside controls for
// session-routing.cjs. Each spawns the real hook with a real stdin payload.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const GUARD = path.join(__dirname, 'dispatch-guard.cjs');
const SESSION = path.join(__dirname, 'session-routing.cjs');

function run(hook, payload, env) {
  const res = spawnSync(process.execPath, [hook], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { status: res.status, stdout: res.stdout };
}

// A scratch root with no git, so the repo is decided by VIVREAL_REPOS alone.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-routes-'));
const portal = path.join(root, 'Vivreal_Portal_Mobile');
fs.mkdirSync(portal, { recursive: true });
const cms = path.join(root, 'VR_CMS_API');
fs.mkdirSync(cms, { recursive: true });
const hq = path.join(root, 'vivreal-hq');
// A .git folder marks the scratch root as a clone root, so the VIVREAL_REPOS override is accepted.
fs.mkdirSync(path.join(hq, '.git'), { recursive: true });
const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'not-vivreal-'));
test.after(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(elsewhere, { recursive: true, force: true });
});

function decisionOf(stdout) {
  assert.ok(stdout.length > 0, 'the guard printed nothing, so it did not deny');
  const out = JSON.parse(stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse');
  return out;
}

test('REFUSE: a general-purpose "Fix ..." dispatch in a Vivreal repo is denied with the coder route', () => {
  const r = run(
    GUARD,
    { cwd: cms, tool_name: 'Agent', tool_input: { subagent_type: 'general-purpose', description: 'Fix the route' } },
    { VIVREAL_REPOS: root },
  );
  assert.equal(r.status, 0);
  const out = decisionOf(r.stdout);
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /^Route this to vivreal-principal:coder \(code in any repo except the portal\)\./);
  assert.match(out.permissionDecisionReason, /starting "\[gp\]"/);
});

test('REFUSE: a dispatch with no subagent_type is treated as general-purpose', () => {
  const r = run(GUARD, { cwd: cms, tool_input: { description: 'Review this diff' } }, { VIVREAL_REPOS: root });
  assert.match(decisionOf(r.stdout).permissionDecisionReason, /vivreal-principal:reviewer/);
});

test('REFUSE in the portal names portal-coder, not coder', () => {
  const r = run(
    GUARD,
    { cwd: portal, tool_input: { subagent_type: 'general-purpose', description: 'Fix the sidebar' } },
    { VIVREAL_REPOS: root },
  );
  assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-principal:portal-coder/);
});

test('ALLOW: a named coder dispatch passes untouched', () => {
  const r = run(
    GUARD,
    { cwd: cms, tool_input: { subagent_type: 'vivreal-principal:coder', description: 'Fix the route' } },
    { VIVREAL_REPOS: root },
  );
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('ALLOW: a "[gp]" general-purpose dispatch passes', () => {
  const r = run(
    GUARD,
    { cwd: cms, tool_input: { subagent_type: 'general-purpose', description: '[gp] Fix the route' } },
    { VIVREAL_REPOS: root },
  );
  assert.equal(r.stdout, '');
});

test('ALLOW: a general-purpose dispatch with no routed first word passes', () => {
  const r = run(
    GUARD,
    { cwd: cms, tool_input: { subagent_type: 'general-purpose', description: 'Summarise the thread' } },
    { VIVREAL_REPOS: root },
  );
  assert.equal(r.stdout, '');
});

test('ALLOW: outside a Vivreal repo the guard stays silent on a routed first word', () => {
  // The plugin installs at user scope, so this hook fires in every repo on the machine.
  // DC2 scopes routing to Vivreal checkouts; the same "Fix ..." the REFUSE case denies must pass here.
  for (const description of ['Fix the route', 'Explain the failing test', 'Review this diff']) {
    const r = run(
      GUARD,
      { cwd: elsewhere, tool_input: { subagent_type: 'general-purpose', description } },
      { VIVREAL_REPOS: root },
    );
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '', `denied "${description}" outside Vivreal`);
  }
});

test('REFUSE: a keyword with a digit (ga4) routes', () => {
  const r = run(
    GUARD,
    { cwd: cms, tool_input: { subagent_type: 'general-purpose', description: 'GA4 numbers for last week' } },
    { VIVREAL_REPOS: root },
  );
  assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-growth-analytics:growth/);
});

test('REFUSE: a dispatch on the legacy Task tool name is still judged', () => {
  const r = run(
    GUARD,
    { cwd: cms, tool_name: 'Task', tool_input: { subagent_type: 'general-purpose', description: 'Fix the route' } },
    { VIVREAL_REPOS: root },
  );
  assert.equal(decisionOf(r.stdout).permissionDecision, 'deny');
});

test('ALLOW: publishing site content is not a package publish', () => {
  for (const description of [
    'Publish the site content corrections',
    'Publish the help page edits to vivreal.io/help',
    'Publish the conversion page',
    'Publish the conversion tracking page',
    'Publish the new version of the help page',
    'Publish the spinner fix on the help page',
  ]) {
    const r = run(
      GUARD,
      { cwd: cms, tool_input: { subagent_type: 'general-purpose', description } },
      { VIVREAL_REPOS: root },
    );
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '', `routed "${description}" to a package route`);
  }
});

test('REFUSE: publishing a package still routes to package-publisher', () => {
  for (const description of [
    'publish @hillbombcreations/schemas',
    'bump the package version',
    'Publish the new package version',
    'Bump the renderer pin',
    'Publish the npm packages',
  ]) {
    const r = run(
      GUARD,
      { cwd: cms, tool_input: { subagent_type: 'general-purpose', description } },
      { VIVREAL_REPOS: root },
    );
    assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-workflow:package-publisher/, description);
  }
});

test('REFUSE: a renderer Studio gate routes to package-publisher (S3)', () => {
  for (const description of ['Studio gate on renderer 1.96.4', 'Gate kit:validate live-view for renderer 1.96.4']) {
    const r = run(
      GUARD,
      { cwd: portal, tool_input: { subagent_type: 'general-purpose', description } },
      { VIVREAL_REPOS: root },
    );
    assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-workflow:package-publisher \(renderer Studio gate/, description);
  }
});

test('ALLOW: a Studio product fix is not the Studio gate (S3)', () => {
  const r = run(
    GUARD,
    { cwd: portal, tool_input: { subagent_type: 'general-purpose', description: 'Studio photo retry fix' } },
    { VIVREAL_REPOS: root },
  );
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('REFUSE: staging a kit republish routes to kit-stager, in any repo', () => {
  for (const [cwd, description] of [[hq, 'Stage the 11 kits at f8578b5'], [cms, 'Stage kit republish for bakery-ansel'], [portal, 'Stage the template store objects']]) {
    const r = run(
      GUARD,
      { cwd, tool_input: { subagent_type: 'general-purpose', description } },
      { VIVREAL_REPOS: root },
    );
    assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-site-migrator:kit-stager \(stage a kit republish/, description);
  }
});

test('ALLOW: "stage" with no kit or template store word is not the kit stage', () => {
  for (const description of ['Stage the release B walk rows', 'Stage 2 review of the plan']) {
    const r = run(
      GUARD,
      { cwd: hq, tool_input: { subagent_type: 'general-purpose', description } },
      { VIVREAL_REPOS: root },
    );
    assert.equal(r.status, 0, description);
    assert.equal(r.stdout, '', description);
  }
});

test('REFUSE: publishing help or vivreal.io content in vivreal-hq routes to help-page-producer (S5)', () => {
  for (const description of ["Publish 6 help articles' content rows", 'Publish the vivreal.io blog fixes']) {
    const r = run(
      GUARD,
      { cwd: hq, tool_input: { subagent_type: 'general-purpose', description } },
      { VIVREAL_REPOS: root },
    );
    assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-content:help-page-producer \(publish help/, description);
  }
});

test('REFUSE: a package publish in vivreal-hq still routes to package-publisher (S5 control)', () => {
  const r = run(
    GUARD,
    { cwd: hq, tool_input: { subagent_type: 'general-purpose', description: 'Publish renderer package 1.96.4' } },
    { VIVREAL_REPOS: root },
  );
  assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-workflow:package-publisher/);
});

test('REFUSE: a usability pass routes to regular-user, and a dry run of a data step to coder (S7)', () => {
  const cases = [
    ['Usability pass on the checkout screens', /^Route this to vivreal-product:regular-user/],
    ['Regular-user read of the new sign-up flow', /^Route this to vivreal-product:regular-user/],
    ['Dry-run the archived orders cleanup', /^Route this to vivreal-principal:coder/],
  ];
  for (const [description, expected] of cases) {
    const r = run(
      GUARD,
      { cwd: cms, tool_input: { subagent_type: 'general-purpose', description } },
      { VIVREAL_REPOS: root },
    );
    assert.match(decisionOf(r.stdout).permissionDecisionReason, expected, description);
  }
});

test('REFUSE: an accessibility dispatch routes to accessibility-walker, in any repo; a named one passes', () => {
  for (const [cwd, description] of [
    [hq, 'Accessibility walk of three help pages'],
    [cms, 'A11y check of one bakery site'],
    [portal, 'Screen reader pass on the booking page'],
    [hq, 'Screen-reader pass on the booking page'],
    [cms, 'Contrast check on the pricing page'],
  ]) {
    const r = run(GUARD, { cwd, tool_input: { subagent_type: 'general-purpose', description } }, { VIVREAL_REPOS: root });
    assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-product:accessibility-walker \(accessibility walks/, description);
  }
  const named = run(
    GUARD,
    { cwd: hq, tool_input: { subagent_type: 'vivreal-product:accessibility-walker', description: 'Accessibility walk of three help pages' } },
    { VIVREAL_REPOS: root },
  );
  assert.equal(named.status, 0);
  assert.equal(named.stdout, '');
});

test('REFUSE: "Walk the release" still routes to qa-walker, not accessibility-walker', () => {
  const r = run(
    GUARD,
    { cwd: hq, tool_input: { subagent_type: 'general-purpose', description: 'Walk the release' } },
    { VIVREAL_REPOS: root },
  );
  assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-product:qa-walker \(product walks/);
});

test('ALLOW: building, planning or reviewing accessibility work is not an accessibility walk', () => {
  for (const [cwd, description] of [
    [portal, 'A11y fix in the portal'],
    [hq, 'Accessibility review of PR 211'],
    [hq, 'Accessibility review pass 2 of PR 211'],
    [hq, 'A11y walker review pass 3'],
    [hq, 'Accessibility plan for release F'],
    [portal, 'Screen reader labels, add them to the menu'],
    [hq, 'Screen the new sign-ups for spam'],
    [hq, 'Contrast the two pricing plans'],
  ]) {
    const r = run(GUARD, { cwd, tool_input: { subagent_type: 'general-purpose', description } }, { VIVREAL_REPOS: root });
    assert.equal(r.status, 0, description);
    assert.equal(r.stdout, '', description);
  }
});

test('ALLOW: "seed" no longer routes; tenant data setup stays on the main thread (S7, Q11)', () => {
  const r = run(
    GUARD,
    { cwd: cms, tool_input: { subagent_type: 'general-purpose', description: 'Seed the QA business with bakery products' } },
    { VIVREAL_REPOS: root },
  );
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

// ---------------------------------------------------------------------------------------------
// Process tune-up skills run 4 (design sections 5 and 6): the site engine's three repos route code
// to sites-coder (the migrator only for kit work), and security probing routes to white-hat.
const renderer = path.join(root, 'vivreal-site-renderer');
const templates = path.join(root, 'Vivreal_Templates');
const migrator = path.join(root, 'Vivreal_Site_Migrator');
for (const dir of [renderer, templates, migrator]) fs.mkdirSync(dir, { recursive: true });

test('REFUSE: a general-purpose code dispatch in the renderer or Templates names sites-coder', () => {
  for (const [cwd, description] of [
    [renderer, 'Fix the hero spacing on long owner names'],
    [renderer, 'Add a no-palette fixture site'],
    [templates, 'Build the ISR revalidate path'],
    [templates, 'Patch the cart badge'],
  ]) {
    const r = run(GUARD, { cwd, tool_input: { subagent_type: 'general-purpose', description } }, { VIVREAL_REPOS: root });
    assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-principal:sites-coder \(site engine code/, description);
  }
});

test('REFUSE: a migrator code dispatch about a kit names sites-coder; one with no kit word stays with coder', () => {
  const kit = run(
    GUARD,
    { cwd: migrator, tool_input: { subagent_type: 'general-purpose', description: 'Fix the bakery identity kit header' } },
    { VIVREAL_REPOS: root },
  );
  assert.match(decisionOf(kit.stdout).permissionDecisionReason, /^Route this to vivreal-principal:sites-coder \(identity kit code/);
  const crawler = run(
    GUARD,
    { cwd: migrator, tool_input: { subagent_type: 'general-purpose', description: 'Fix the crawler timeout' } },
    { VIVREAL_REPOS: root },
  );
  assert.match(decisionOf(crawler.stdout).permissionDecisionReason, /^Route this to vivreal-principal:coder \(code in any repo/);
});

test('REFUSE: a NAMED coder dispatch in the renderer is denied with sites-coder named (design section 6)', () => {
  for (const [cwd, type, description] of [
    [renderer, 'vivreal-principal:coder', 'Fix the hero spacing on long owner names'],
    [templates, 'vivreal-principal:coder', 'Implement the per-site font loader'],
    [migrator, 'coder', 'Build the florist kit'],
  ]) {
    const r = run(GUARD, { cwd, tool_input: { subagent_type: type, description } }, { VIVREAL_REPOS: root });
    const reason = decisionOf(r.stdout).permissionDecisionReason;
    assert.match(reason, /^Route this to vivreal-principal:sites-coder/, description);
    assert.match(reason, /belongs to that specialist, not vivreal-principal:coder\.$/);
  }
});

test('REFUSE: a NAMED coder dispatch in the portal is denied with portal-coder named (same door)', () => {
  const r = run(
    GUARD,
    { cwd: portal, tool_input: { subagent_type: 'vivreal-principal:coder', description: 'Fix the sidebar' } },
    { VIVREAL_REPOS: root },
  );
  assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-principal:portal-coder/);
});

test('ALLOW: a named coder passes where no specialist owns the work', () => {
  for (const [cwd, description] of [
    [cms, 'Fix the route'],
    [migrator, 'Fix the crawler timeout'],
    [renderer, 'Review the publish notes'],
  ]) {
    const r = run(GUARD, { cwd, tool_input: { subagent_type: 'vivreal-principal:coder', description } }, { VIVREAL_REPOS: root });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '', `${cwd}: ${description}`);
  }
});

// Skills review pass 1 N-1 and pass 2 B-13: from an hq main thread the guard judged hq only, and the
// N-1 fix then judged every worktree a brief cited, refusing a CMS brief that cites portal and
// renderer read worktrees. The guard now judges the session folder plus the brief's own Worktree
// section, nothing else. A worktree is a git checkout whose origin names the repo, as `_wt/` ones are.
function worktreeOf(name, repo) {
  const dir = path.join(root, '_wt', name);
  fs.mkdirSync(dir, { recursive: true });
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  for (const args of [['init', '-q'], ['remote', 'add', 'origin', `https://github.com/HillBombCreations/${repo}.git`]]) {
    const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
  }
  return dir.replace(/\\/g, '/');
}
const rendererWt = worktreeOf('renderer-hero', 'vivreal-site-renderer');
const portalWt = worktreeOf('portal-read', 'Vivreal_Portal_Mobile');
const cmsWt = worktreeOf('cms-route', 'VR_CMS_API');
fs.mkdirSync(hq, { recursive: true });
const coderFrom = (cwd, description, prompt) =>
  run(GUARD, { cwd, tool_input: { subagent_type: 'vivreal-principal:coder', description, prompt } }, { VIVREAL_REPOS: root });

const OWN_WORKTREE_REFUSE = [
  ['a `Worktree:` line', `Repo: renderer.\nWorktree: ${rendererWt}, branch fix/hero.`, /sites-coder/],
  ['a list item with bold markers', `- **Worktree:** ${rendererWt} (fresh from origin/master)`, /sites-coder/],
  ['a `## Worktree` heading', `## Worktree\n\n${rendererWt}\n\n## Task\nFix the hero.`, /sites-coder/],
  ['a portal worktree on its Worktree line', `Worktree: ${portalWt}`, /portal-coder/],
];
for (const [name, prompt, rx] of OWN_WORKTREE_REFUSE) {
  test(`REFUSE (B-13): a named coder from an hq main thread whose own worktree, on ${name}, is a specialist's`, () => {
    assert.match(decisionOf(coderFrom(hq, 'Fix the hero spacing', prompt).stdout).permissionDecisionReason, rx);
  });
}

// The review's B-13 case: a CMS brief citing the portal and renderer worktrees it reads callers from.
const CMS_BRIEF = [
  `Worktree: ${cmsWt}, branch fix/route.`,
  `Read worktrees: portal callers at ${portalWt}, renderer callers at ${rendererWt}.`,
  `Grep ${portalWt}/src for the route; it lives in Vivreal_Portal_Mobile and vivreal-site-renderer.`,
].join('\n');
const CITED_ALLOW = [
  ['from hq, a CMS brief citing portal and renderer read worktrees', hq, 'Fix the CMS route', CMS_BRIEF],
  ['from the CMS checkout, the same brief', cms, 'Fix the CMS route', CMS_BRIEF],
  ['from the CMS worktree itself, the same brief', cmsWt, 'Fix the CMS route', CMS_BRIEF],
  ['a description naming the portal and renderer (callers, not the repo)', hq, 'Fix the CMS route Vivreal_Portal_Mobile and vivreal-site-renderer call', CMS_BRIEF],
  ['read worktrees cited before the Worktree line', hq, 'Fix the CMS route', `Callers: ${portalWt} and ${rendererWt}.\nWorktree: ${cmsWt}`],
  ['a brief with no Worktree section, citing a renderer worktree', hq, 'Fix the docs lint', `Read ${rendererWt}/src/hero.tsx for the call.`],
  // Pass 3 B-19: `Worktree` must be a whole word followed by a colon, or a heading reading only `Worktree`.
  ['a `Worktrees to read:` line before the brief\'s own Worktree line (B-19)', hq, 'Fix the CMS route', `Worktrees to read: ${portalWt}\nWorktree: ${cmsWt}`],
  ['a `Worktree hygiene:` line before the brief\'s own Worktree line (B-19)', hq, 'Fix the CMS route', `Worktree hygiene: remove ${rendererWt} when done.\nWorktree: ${cmsWt}`],
  ['a `## Worktree notes` heading over a renderer worktree (B-19)', hq, 'Fix the CMS route', `## Worktree notes\n\n${rendererWt}\n\nWorktree: ${cmsWt}`],
];
for (const [name, cwd, description, prompt] of CITED_ALLOW) {
  test(`ALLOW (B-13): ${name}`, () => {
    const r = coderFrom(cwd, description, prompt);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '', name);
  });
}

test('ALLOW: named sites-coder and portal-coder dispatches pass in their own repos', () => {
  for (const [cwd, type] of [
    [renderer, 'vivreal-principal:sites-coder'],
    [templates, 'vivreal-principal:sites-coder'],
    [portal, 'vivreal-principal:portal-coder'],
  ]) {
    const r = run(GUARD, { cwd, tool_input: { subagent_type: type, description: 'Fix the hero spacing' } }, { VIVREAL_REPOS: root });
    assert.equal(r.stdout, '', type);
  }
});

test('REFUSE: security probing routes to white-hat in any repo; a named white-hat passes', () => {
  for (const [cwd, description] of [
    [cms, 'Pentest the tenant routes on the PR head'],
    [hq, 'White-hat RELEASE mode beside the walk'],
  ]) {
    const r = run(GUARD, { cwd, tool_input: { subagent_type: 'general-purpose', description } }, { VIVREAL_REPOS: root });
    assert.match(decisionOf(r.stdout).permissionDecisionReason, /^Route this to vivreal-principal:white-hat \(security probing/, description);
  }
  const named = run(
    GUARD,
    { cwd: cms, tool_input: { subagent_type: 'vivreal-principal:white-hat', description: 'Pentest the tenant routes' } },
    { VIVREAL_REPOS: root },
  );
  assert.equal(named.stdout, '');
});

test('session hook lists sites-coder inside the renderer, and not inside the CMS', () => {
  const inRenderer = run(SESSION, { cwd: renderer }, { VIVREAL_REPOS: root, NODE_AUTH_TOKEN: '', CLAUDE_ENV_FILE: '' });
  assert.match(inRenderer.stdout, /site engine code \(renderer\): vivreal-principal:sites-coder/);
  const inCms = run(SESSION, { cwd: cms }, { VIVREAL_REPOS: root, NODE_AUTH_TOKEN: '', CLAUDE_ENV_FILE: '' });
  assert.match(inCms.stdout, /Vivreal routing for VR_CMS_API/);
  assert.doesNotMatch(inCms.stdout, /sites-coder/);
});

test('session hook prints nothing outside a Vivreal checkout (control)', () => {
  const r = run(SESSION, { cwd: elsewhere }, { VIVREAL_REPOS: root });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('session hook prints the portal routes inside the portal', () => {
  const r = run(SESSION, { cwd: portal }, { VIVREAL_REPOS: root, NODE_AUTH_TOKEN: '', CLAUDE_ENV_FILE: '' });
  assert.equal(r.status, 0);
  const lines = r.stdout.trim().split('\n');
  assert.ok(lines.length > 5 && lines.length <= 40, `printed ${lines.length} lines`);
  assert.match(r.stdout, /Vivreal routing for Vivreal_Portal_Mobile/);
  assert.match(r.stdout, /portal code: vivreal-principal:portal-coder \(say the mode/);
  assert.match(r.stdout, /Dispatch template: .*dispatch-template\.md/);
  assert.match(
    r.stdout,
    /^Owner rules: printed by the shared-rules hook; the book is \$VIVREAL_REPOS\/_wt\/hq-main\/docs\/standards\/process\.md$/m,
  );
  assert.match(r.stdout, /Doctor: VIVREAL_REPOS set \(override\), NODE_AUTH_TOKEN MISSING/);
  assert.doesNotMatch(r.stdout, /tutorial-maker/, 'an hq-only route leaked into the portal block');
});

// ---------------------------------------------------------------------------------------------
// Zero configuration: repos-root.cjs derives the clone root, and the session hook exports it to
// Bash through CLAUDE_ENV_FILE only when no override is set (universal-setup research 2.1, 2.2).

// Required lazily, inside each test, so this file still loads at a base commit without it.
const resolveReposRoot = (...args) => require('./repos-root.cjs').resolveReposRoot(...args);
// The exact shell text the session hook must append, written out here rather than imported, so the
// test checks what lands in the file, not what the module declares.
// npm and npx run through the token wrapper beside the hook (owners, 2026-11-04: one shared read-only
// packages token from AWS, never `gh auth token`).
const WRAPPER = path.join(__dirname, 'npm-token.cjs');
const WRAPPER_FWD = WRAPPER.split(path.sep).join('/');
const NPM_FUNCTIONS = [
  `npm() { node '${WRAPPER_FWD}' npm "$@"; }`,
  `npx() { node '${WRAPPER_FWD}' npx "$@"; }`,
];

function git(cwd, ...args) {
  const res = spawnSync('git', ['-c', 'user.name=probe', '-c', 'user.email=probe@example.invalid', '-c', 'init.defaultBranch=main', ...args], {
    cwd,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

const real = (p) => fs.realpathSync.native(p);

// A clone root with hq marked as a clone, one real git repo with a commit, a worktree of it under
// _wt/, an _ops/ folder that is not a repo, and a subfolder inside the repo.
const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-clone-root-'));
fs.mkdirSync(path.join(tree, 'vivreal-hq', '.git'), { recursive: true });
const repoDir = path.join(tree, 'VR_CMS_API');
fs.mkdirSync(path.join(repoDir, 'src', 'deep'), { recursive: true });
git(repoDir, 'init', '-q');
git(repoDir, 'commit', '-q', '--allow-empty', '-m', 'probe');
// A real Vivreal checkout names its origin, which is how the hooks recognise it with no root at all.
git(repoDir, 'remote', 'add', 'origin', 'https://github.com/HillBombCreations/VR_CMS_API.git');
const wtDir = path.join(tree, '_wt', 'cms-probe');
git(repoDir, 'worktree', 'add', '-q', '--detach', wtDir);
const opsDir = path.join(tree, '_ops', 'one-shot');
fs.mkdirSync(opsDir, { recursive: true });
// A folder with no clone root anywhere above it.
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-no-root-'));
test.after(() => {
  fs.rmSync(tree, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

const noOverride = () => {
  const env = { ...process.env };
  delete env.VIVREAL_REPOS;
  return env;
};

test('ALLOW: the clone root is derived from a main checkout, a subfolder, a _wt worktree and a non-git _ops folder', () => {
  for (const start of [repoDir, path.join(repoDir, 'src', 'deep'), wtDir, opsDir]) {
    const r = resolveReposRoot({ env: noOverride(), starts: [start], cwd: outside });
    assert.ok(r.root, `no root from ${start}: ${r.reason}`);
    assert.equal(real(r.root), real(tree), `wrong root from ${start}`);
    assert.ok(r.source === 'git' || r.source === 'ancestor', `source ${r.source}`);
    assert.equal(real(r.from), real(start));
  }
});

test('REFUSE: no clone root above the start gives null and a reason, never a guess', () => {
  const r = resolveReposRoot({ env: noOverride(), starts: [outside], cwd: outside });
  assert.equal(r.root, null);
  assert.match(r.reason, /no folder holding a vivreal-hq clone was found from /);
});

test('ALLOW: a valid VIVREAL_REPOS override wins over derivation', () => {
  const r = resolveReposRoot({ env: { ...noOverride(), VIVREAL_REPOS: tree }, starts: [outside], cwd: outside });
  assert.equal(real(r.root), real(tree));
  assert.equal(r.source, 'VIVREAL_REPOS');
});

test('REFUSE: a wrong VIVREAL_REPOS is refused loudly, never replaced by a derived root (hq policy)', () => {
  const cases = [
    [outside, /VIVREAL_REPOS \(.+\) holds no vivreal-hq clone; unset it to derive the folder/],
    ['repos', /VIVREAL_REPOS is set to a relative path \(repos\)/],
  ];
  for (const [bad, reason] of cases) {
    // repoDir would derive a root, so a non-null root here would mean the override was replaced.
    const r = resolveReposRoot({ env: { ...noOverride(), VIVREAL_REPOS: bad }, starts: [repoDir], cwd: repoDir });
    assert.equal(r.root, null, `override ${bad} was replaced by ${r.root}`);
    assert.match(r.reason, reason);
  }
});

test('session hook: a wrong VIVREAL_REPOS is reported as refused, and no export replaces it', () => {
  const r = runSession(repoDir, { VIVREAL_REPOS: outside });
  assert.match(r.stdout, /Doctor: VIVREAL_REPOS set but REFUSED \(VIVREAL_REPOS \(.+\) holds no vivreal-hq clone/);
  assert.ok(!r.lines.some((l) => l.startsWith('export VIVREAL_REPOS')), 'a refused override was replaced');
});

function runSession(cwd, overrides) {
  const envFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vr-envfile-')), 'env.sh');
  fs.writeFileSync(envFile, '');
  const env = noOverride();
  delete env.NODE_AUTH_TOKEN;
  delete env.CLAUDE_PROJECT_DIR;
  Object.assign(env, { CLAUDE_ENV_FILE: envFile }, overrides);
  const res = spawnSync(process.execPath, [SESSION], { cwd, input: JSON.stringify({ cwd }), encoding: 'utf8', env });
  const lines = fs.readFileSync(envFile, 'utf8').split('\n').filter(Boolean);
  fs.rmSync(path.dirname(envFile), { recursive: true, force: true });
  return { status: res.status, stdout: res.stdout, lines };
}

test('session hook with no overrides appends exactly the derived export and the two npm functions', () => {
  const r = runSession(repoDir, {});
  assert.equal(r.status, 0);
  assert.equal(r.lines.length, 3, `appended ${JSON.stringify(r.lines)}`);
  const m = r.lines[0].match(/^export VIVREAL_REPOS='([^']+)'$/);
  assert.ok(m, `first line is not the export: ${r.lines[0]}`);
  assert.equal(real(m[1]), real(tree));
  assert.deepEqual(r.lines.slice(1), NPM_FUNCTIONS);
  assert.match(r.stdout, /Vivreal routing for VR_CMS_API/);
  assert.match(r.stdout, /Doctor: VIVREAL_REPOS derived from .*, exported to Bash, NODE_AUTH_TOKEN read-only packages token from AWS per npm call in Bash \(install and read commands only, publish gets the write token, others none\)/);
});

test('session hook: a set VIVREAL_REPOS suppresses the export; the npm functions are written even with a token set, so builds are stripped', () => {
  const both = runSession(repoDir, { VIVREAL_REPOS: tree, NODE_AUTH_TOKEN: 'set-by-test' });
  assert.deepEqual(both.lines, NPM_FUNCTIONS, `appended ${JSON.stringify(both.lines)}`);
  assert.match(both.stdout, /Doctor: VIVREAL_REPOS set \(override\), NODE_AUTH_TOKEN set \(override; install and read commands only/);
  const reposOnly = runSession(repoDir, { VIVREAL_REPOS: tree });
  assert.deepEqual(reposOnly.lines, NPM_FUNCTIONS);
  assert.ok(!reposOnly.lines.some((l) => l.startsWith('export VIVREAL_REPOS')), 'an override was replaced');
});

// Release D, L-D-03: a token was regenerated after `timeout 60 npm view` failed E401, because the
// npm function never ran. The doctor line says where the wrapper reaches, with or without an override.
test('session hook: the doctor line says the token reaches npm only as the command word, never behind timeout (L-D-03)', () => {
  const reach = /only where npm is the command word itself: behind timeout, env, xargs or bash -c npm runs with no token, so an E401 there proves nothing about the token/;
  assert.match(runSession(repoDir, {}).stdout, reach);
  assert.match(runSession(repoDir, { NODE_AUTH_TOKEN: 'set-by-test' }).stdout, reach);
});

test('session hook outside any Vivreal checkout writes nothing to CLAUDE_ENV_FILE (control)', () => {
  const r = runSession(outside, {});
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.deepEqual(r.lines, []);
});

// Release E, L-E-05: SessionStart fires again at every compaction, and the hook appended its lines
// each time (58 lines after about 29 compactions; the Bash tool then refused every command). Each
// run here points the REAL hook at one kept env file, as a long session does.
function runSessionOn(envFile, overrides) {
  const env = noOverride();
  delete env.NODE_AUTH_TOKEN;
  delete env.CLAUDE_PROJECT_DIR;
  Object.assign(env, { CLAUDE_ENV_FILE: envFile }, overrides);
  const res = spawnSync(process.execPath, [SESSION], { cwd: repoDir, input: JSON.stringify({ cwd: repoDir }), encoding: 'utf8', env });
  return { status: res.status, stdout: res.stdout, text: fs.readFileSync(envFile, 'utf8') };
}

function keptEnvFile(content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-envfile-kept-'));
  const file = path.join(dir, 'env.sh');
  if (content !== undefined) fs.writeFileSync(file, content);
  return { dir, file };
}

test('REFUSE: a second and a third SessionStart on one env file add nothing; one copy of each line stays (L-E-05)', () => {
  const { dir, file } = keptEnvFile('');
  try {
    const first = runSessionOn(file, {});
    assert.equal(first.status, 0);
    const second = runSessionOn(file, {});
    const third = runSessionOn(file, {});
    assert.equal(second.text, first.text, 'the second SessionStart appended to the env file');
    assert.equal(third.text, first.text, 'the third SessionStart appended to the env file');
    const lines = third.text.split('\n').filter(Boolean);
    for (const fn of NPM_FUNCTIONS) assert.equal(lines.filter((l) => l === fn).length, 1, `copies of ${fn}`);
    assert.equal(lines.filter((l) => l.startsWith('export VIVREAL_REPOS=')).length, 1, 'copies of the export');
    assert.match(third.stdout, /exported to Bash/, 'a file already holding the lines still counts as exported');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('REFUSE: an env file another hook wrote, already holding our lines, gets nothing appended (L-E-05)', () => {
  const held = ['export OTHER_HOOK=1', ...NPM_FUNCTIONS, ''].join('\n');
  const { dir, file } = keptEnvFile(held);
  try {
    const r = runSessionOn(file, { VIVREAL_REPOS: tree });
    assert.equal(r.status, 0);
    assert.equal(r.text, held);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ALLOW: the first SessionStart writes every line; a file missing one line gets exactly that line (L-E-05)', () => {
  const fresh = keptEnvFile(undefined);
  try {
    const r = runSessionOn(fresh.file, { VIVREAL_REPOS: tree });
    assert.equal(r.text, NPM_FUNCTIONS.join('\n') + '\n', 'a missing env file is written whole');
  } finally {
    fs.rmSync(fresh.dir, { recursive: true, force: true });
  }
  // The other hook's last line has no newline: the appended line must start on its own line.
  const partial = keptEnvFile(`export OTHER_HOOK=1\n${NPM_FUNCTIONS[0]}`);
  try {
    const r = runSessionOn(partial.file, { VIVREAL_REPOS: tree });
    assert.equal(r.text, `export OTHER_HOOK=1\n${NPM_FUNCTIONS[0]}\n${NPM_FUNCTIONS[1]}\n`);
  } finally {
    fs.rmSync(partial.dir, { recursive: true, force: true });
  }
});

test('REFUSE: no line the session hook writes uses gh auth token (owners, 2026-11-04)', () => {
  const r = runSession(repoDir, {});
  assert.ok(r.lines.length > 0, 'the hook wrote nothing, so this check saw nothing');
  for (const line of r.lines) assert.doesNotMatch(line, /gh auth token/, `a gh token path survives: ${line}`);
  for (const fn of NPM_FUNCTIONS) assert.doesNotMatch(fn, /echo|printf|NODE_AUTH_TOKEN/);
});

// ---------------------------------------------------------------------------------------------
// npm-token.cjs: NODE_AUTH_TOKEN from the env override, else the shared read-only packages token
// in AWS (name from private-names.json key packagesTokenSecret), else a message naming the missing
// part. A fake `aws` and a fake `npm`/`npx` first on PATH record what each was handed.

const TOKEN = 'ghp_FAKE' + 'packages0token0for0tests';
const WRITE_TOKEN = 'ghp_FAKE' + 'write0token0for0tests';
const SECRET_NAME = 'example/packages-token';
const WRITE_SECRET_NAME = 'example/packages-write-token';
const NAMES = { packagesTokenSecret: SECRET_NAME, packagesWriteTokenSecret: WRITE_SECRET_NAME };
const isWin = process.platform === 'win32';
const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-npm-token-'));
const fakeBin = path.join(fake, 'bin');
fs.mkdirSync(path.join(fakeBin, 'node_modules', 'npm', 'bin'), { recursive: true });
test.after(() => fs.rmSync(fake, { recursive: true, force: true }));
fs.writeFileSync(
  path.join(fakeBin, 'fake-aws.js'),
  [
    "const fs = require('fs');",
    "fs.appendFileSync(process.env.FAKE_AWS_LOG, JSON.stringify(process.argv.slice(2)) + '\\n');",
    "const mode = process.env.FAKE_AWS_MODE || 'ok';",
    "if (mode === 'notfound') { process.stderr.write('An error occurred (ResourceNotFoundException) when calling the GetSecretValue operation'); process.exit(254); }",
    "if (mode === 'nocreds') { process.stderr.write('Unable to locate credentials. You can configure credentials by running \"aws configure\".'); process.exit(253); }",
    "if (mode === 'deadkey') { process.stderr.write('An error occurred (UnrecognizedClientException) when calling the GetSecretValue operation: The security token included in the request is invalid.'); process.exit(254); }",
    "if (mode === 'nosso') { process.stderr.write('Error loading SSO Token: Token for example does not exist'); process.exit(255); }",
    "if (mode === 'nologin') { process.stderr.write(\"Your session has expired. Please reauthenticate using 'aws login'.\"); process.exit(255); }",
    "if (mode === 'expired') { process.stderr.write('An error occurred (ExpiredTokenException) when calling the GetSecretValue operation: The security token included in the request is expired'); process.exit(254); }",
    "if (mode === 'nokey') { process.stdout.write(JSON.stringify({ OTHER: 'x' })); process.exit(0); }",
    "const id = process.argv[process.argv.indexOf('--secret-id') + 1];",
    "process.stdout.write(JSON.stringify({ NODE_AUTH_TOKEN: id === process.env.FAKE_WRITE_ID ? process.env.FAKE_WRITE_TOKEN : process.env.FAKE_TOKEN }));",
  ].join('\n'),
);
const FAKE_TOOL = [
  "const fs = require('fs');",
  "const argv = process.argv.slice(2);",
  "if (argv[0] === 'pack' && argv.includes('--pack-destination')) {",
  "  const dest = argv[argv.indexOf('--pack-destination') + 1];",
  "  fs.mkdirSync(dest, { recursive: true });",
  "  fs.writeFileSync(require('path').join(dest, 'vr-token-probe-1.0.0.tgz'), 'fake tarball');",
  "}",
  "fs.appendFileSync(process.env.FAKE_NPM_LOG + '.all', JSON.stringify({ args: argv, hasToken: Boolean(process.env.NODE_AUTH_TOKEN) }) + '\\n');",
  "fs.writeFileSync(process.env.FAKE_NPM_LOG, JSON.stringify({",
  "  tool: process.env.FAKE_TOOL_NAME || 'unknown',",
  "  args: process.argv.slice(2),",
  "  hasToken: Boolean(process.env.NODE_AUTH_TOKEN),",
  "  tokenMatches: process.env.NODE_AUTH_TOKEN === process.env.FAKE_TOKEN || process.env.NODE_AUTH_TOKEN === process.env.FAKE_OVERRIDE,",
  "  which: !process.env.NODE_AUTH_TOKEN ? 'none' : process.env.NODE_AUTH_TOKEN === process.env.FAKE_TOKEN ? 'read'",
  "    : process.env.NODE_AUTH_TOKEN === process.env.FAKE_WRITE_TOKEN ? 'write'",
  "    : process.env.NODE_AUTH_TOKEN === process.env.FAKE_OVERRIDE ? 'override' : 'other',",
  "}));",
  "process.stdout.write('fake tool ran\\n');",
  "process.exit(Number(process.env.FAKE_TOOL_EXIT || 0));",
].join('\n');
for (const tool of ['npm', 'npx']) {
  const cli = path.join(fakeBin, 'node_modules', 'npm', 'bin', `${tool}-cli.js`);
  fs.writeFileSync(cli, FAKE_TOOL.replace("process.env.FAKE_TOOL_NAME || 'unknown'", `'${tool}'`));
  if (isWin) {
    // The wrapper runs the CLI script beside npm.cmd with node, so the .cmd only has to exist.
    fs.writeFileSync(path.join(fakeBin, `${tool}.cmd`), `@"${process.execPath}" "%~dp0node_modules\\npm\\bin\\${tool}-cli.js" %*\r\n`);
  } else {
    fs.writeFileSync(path.join(fakeBin, tool), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/node_modules/npm/bin/${tool}-cli.js" "$@"\n`);
    fs.chmodSync(path.join(fakeBin, tool), 0o755);
  }
}
// The fake aws in two places: beside the fake npm and npx, and alone, so a test can run REAL npm.
const awsOnlyBin = path.join(fake, 'aws-only');
fs.mkdirSync(awsOnlyBin, { recursive: true });
fs.copyFileSync(path.join(fakeBin, 'fake-aws.js'), path.join(awsOnlyBin, 'fake-aws.js'));
for (const dir of [fakeBin, awsOnlyBin]) {
  if (isWin) {
    fs.writeFileSync(path.join(dir, 'aws.cmd'), `@"${process.execPath}" "%~dp0fake-aws.js" %*\r\n`);
  } else {
    fs.writeFileSync(path.join(dir, 'aws'), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/fake-aws.js" "$@"\n`);
    fs.chmodSync(path.join(dir, 'aws'), 0o755);
  }
}

let tokenRuns = 0;
/**
 * A clone root whose private names file carries `names` (none when `names` is null), and a package
 * folder in it with `pkg` as its package.json.
 */
function tokenRoot(names, pkg = { name: 'vr-token-probe', version: '1.0.0' }) {
  tokenRuns += 1;
  const r = path.join(fake, `root-${tokenRuns}`);
  fs.mkdirSync(path.join(r, 'vivreal-hq', '.git'), { recursive: true });
  fs.mkdirSync(path.join(r, 'VR_CMS_API'), { recursive: true });
  fs.writeFileSync(path.join(r, 'VR_CMS_API', 'package.json'), JSON.stringify(pkg, null, 2));
  if (names) {
    fs.mkdirSync(path.join(r, 'vivreal-hq', '.vivreal'), { recursive: true });
    fs.writeFileSync(path.join(r, 'vivreal-hq', '.vivreal', 'private-names.json'), JSON.stringify(names));
  }
  return path.join(r, 'VR_CMS_API');
}

function runWrapper(cwd, tool, args, extraEnv = {}, bin = fakeBin) {
  tokenRuns += 1;
  const awsLog = path.join(fake, `aws-${tokenRuns}.log`);
  const npmLog = path.join(fake, `npm-${tokenRuns}.json`);
  const env = { ...process.env, FAKE_AWS_LOG: awsLog, FAKE_NPM_LOG: npmLog, FAKE_TOKEN: TOKEN, FAKE_WRITE_TOKEN: WRITE_TOKEN, FAKE_WRITE_ID: WRITE_SECRET_NAME };
  for (const k of ['VIVREAL_REPOS', 'NODE_AUTH_TOKEN', 'CLAUDE_PROJECT_DIR', 'FAKE_AWS_MODE', 'FAKE_OVERRIDE', 'FAKE_TOOL_EXIT']) delete env[k];
  Object.assign(env, extraEnv);
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  env[pathKey] = bin + path.delimiter + (env[pathKey] || '');
  const res = spawnSync(process.execPath, [WRAPPER, tool, ...args], { cwd, env, encoding: 'utf8', timeout: 60000 });
  const awsCalls = fs.existsSync(awsLog)
    ? fs.readFileSync(awsLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : [];
  const child = fs.existsSync(npmLog) ? JSON.parse(fs.readFileSync(npmLog, 'utf8')) : null;
  const calls = fs.existsSync(npmLog + '.all')
    ? fs.readFileSync(npmLog + '.all', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : [];
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '', awsCalls, child, calls };
}

const neverLeaks = (r) => {
  for (const t of [TOKEN, WRITE_TOKEN]) {
    assert.ok(!r.stdout.includes(t), 'a token reached stdout');
    assert.ok(!r.stderr.includes(t), 'a token reached stderr');
    assert.ok(!(r.child && r.child.args.some((a) => a.includes(t))), 'a token reached argv');
  }
};

test('ALLOW: the shared token reaches only the npm child env, never stdout, stderr or argv', () => {
  const r = runWrapper(tokenRoot(NAMES), 'npm', ['ci', '--arg with space']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.child, `the fake npm never ran: ${r.stderr}`);
  assert.equal(r.child.tool, 'npm');
  assert.deepEqual(r.child.args, ['ci', '--arg with space']);
  assert.equal(r.child.hasToken, true);
  assert.equal(r.child.tokenMatches, true);
  assert.deepEqual(r.awsCalls, [['secretsmanager', 'get-secret-value', '--secret-id', SECRET_NAME, '--query', 'SecretString', '--output', 'text']]);
  assert.equal(r.stderr, '');
  neverLeaks(r);
});

test('ALLOW: npx naming @hillbombcreations/ gets the read token', () => {
  const r = runWrapper(tokenRoot(NAMES), 'npx', ['@hillbombcreations/' + 'site-loader', 'check']);
  assert.equal(r.child && r.child.tool, 'npx');
  assert.equal(r.child.tokenMatches, true);
  neverLeaks(r);
});

test('ALLOW: a NODE_AUTH_TOKEN already set wins, and aws is never called', () => {
  const r = runWrapper(tokenRoot(NAMES), 'npm', ['view', 'x'], { NODE_AUTH_TOKEN: 'override-token', FAKE_OVERRIDE: 'override-token' });
  assert.deepEqual(r.awsCalls, []);
  assert.equal(r.child.hasToken, true);
  assert.equal(r.child.tokenMatches, true);
});

test('ALLOW: the child exit code is the wrapper exit code', () => {
  const r = runWrapper(tokenRoot(NAMES), 'npm', ['test'], { FAKE_TOOL_EXIT: '3' });
  assert.equal(r.status, 3);
});

test('ALLOW: install-type commands get the READ token, from the read secret', () => {
  for (const args of [['ci'], ['install'], ['i', 'x'], ['add', 'x'], ['update'], ['view', 'x'], ['info', 'x'], ['outdated'], ['--prefix', 'sub', 'ci']]) {
    const r = runWrapper(tokenRoot(NAMES), 'npm', args);
    assert.equal(r.child && r.child.which, 'read', `npm ${args.join(' ')} got ${r.child && r.child.which}`);
    assert.deepEqual(r.awsCalls.map((c) => c[c.indexOf('--secret-id') + 1]), [SECRET_NAME]);
    neverLeaks(r);
  }
});

test('ALLOW: npm publish ONLY gets the WRITE token, from the write secret', () => {
  const r = runWrapper(tokenRoot(NAMES), 'npm', ['publish']);
  assert.equal(r.child && r.child.which, 'write');
  assert.deepEqual(r.awsCalls.map((c) => c[c.indexOf('--secret-id') + 1]), [WRITE_SECRET_NAME]);
  neverLeaks(r);
});

// A preload that records every spawnSync the wrapper itself makes (not its children), then lets
// the real call through, so the run still behaves exactly as in a session.
const SPAWN_STUB = path.join(fake, 'spawn-stub.cjs');
fs.writeFileSync(
  SPAWN_STUB,
  [
    "const cp = require('child_process');",
    "const fs = require('fs');",
    "const real = cp.spawnSync;",
    "cp.spawnSync = function (file, args, opts) {",
    "  if (String(process.argv[1] || '').endsWith('npm-token.cjs')) {",
    "    fs.appendFileSync(process.env.SPAWN_LOG, JSON.stringify({ file: require('path').basename(String(file)), windowsHide: Boolean(opts && opts.windowsHide === true) }) + '\\n');",
    "  }",
    "  return real.apply(this, arguments);",
    "};",
  ].join('\n'),
);

test('REFUSE: both wrapper spawns (aws and the npm child) are recorded with windowsHide, so no console window opens', () => {
  const spawnLog = path.join(fake, 'spawn-hide.log');
  const preload = SPAWN_STUB.split(path.sep).join('/');
  const r = runWrapper(tokenRoot(NAMES), 'npm', ['ci'], { SPAWN_LOG: spawnLog, NODE_OPTIONS: `--require "${preload}"` });
  assert.equal(r.status, 0, r.stderr);
  const calls = fs.readFileSync(spawnLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  // repos-root.cjs also spawns git to find the clone root; every spawn is held to the same rule.
  const npmChild = isWin ? path.basename(process.execPath) : 'npm';
  assert.ok(calls.some((c) => /^aws/.test(c.file)), `the aws spawn was not recorded: ${JSON.stringify(calls)}`);
  assert.equal(calls[calls.length - 1].file, npmChild, `the npm child spawn was not recorded last: ${JSON.stringify(calls)}`);
  for (const c of calls) assert.equal(c.windowsHide, true, `${c.file} was spawned without windowsHide`);
  // ALLOW: hiding the window does not swallow output; the child's stdout still reaches the caller.
  assert.match(r.stdout, /fake tool ran/);
  assert.equal(r.child.which, 'read');
  neverLeaks(r);
});

test('ALLOW: npm view and its aliases, and npm pack of an @hillbombcreations/ registry spec, get the READ token', () => {
  const spec = '@hillbombcreations/' + 'site-renderer@1.98.2';
  const cases = [
    ['view', spec, 'dist.integrity'],
    ['show', spec, 'version'],
    ['v', spec],
    ['pack', spec],
    ['pack', spec, '--pack-destination', 'out'],
    ['pack', '--json', '@hillbombcreations/' + 'tier-quotas@latest', '@hillbombcreations/' + 'schemas@^2.1.0'],
  ];
  for (const args of cases) {
    const r = runWrapper(tokenRoot(NAMES), 'npm', args);
    assert.equal(r.child && r.child.which, 'read', `npm ${args.join(' ')} got ${r.child && r.child.which}`);
    assert.deepEqual(r.awsCalls.map((c) => c[c.indexOf('--secret-id') + 1]), [SECRET_NAME]);
    neverLeaks(r);
  }
});

test('REFUSE: npm pack of a folder, a tarball, a git or file spec, or another scope gets NO token and never calls aws', () => {
  const cases = [
    ['pack'],
    ['pack', '--dry-run'],
    ['pack', '.'],
    ['pack', './sub'],
    ['pack', 'probe-1.0.0.tgz'],
    ['pack', 'lodash@4.17.21'],
    ['pack', '@hillbombcreations/' + 'x@github:HillBombCreations/x'],
    ['pack', '@hillbombcreations/' + 'x@file:../x'],
    ['pack', 'github:HillBombCreations/' + 'site-renderer'],
    ['pack', '@hillbombcreations/' + 'site-renderer@1.98.2', '.'],
    ['pack', '--pack-destination', '@hillbombcreations/' + 'x'],
  ];
  for (const args of cases) {
    const r = runWrapper(tokenRoot(NAMES), 'npm', args);
    assert.equal(r.child && r.child.hasToken, false, `npm ${args.join(' ')} saw a token`);
    assert.deepEqual(r.awsCalls, [], `npm ${args.join(' ')} called aws`);
  }
});

test('REFUSE: npm publish never gets the READ token, even of an @hillbombcreations/ spec or when the read secret is all there is', () => {
  const both = runWrapper(tokenRoot(NAMES), 'npm', ['publish']);
  assert.notEqual(both.child && both.child.which, 'read');
  assert.ok(!both.awsCalls.some((c) => c.includes(SECRET_NAME)), 'publish fetched the read secret');
  const scoped = runWrapper(tokenRoot(NAMES), 'npm', ['publish', '@hillbombcreations/' + 'site-renderer@1.98.2']);
  assert.equal(scoped.child, null, 'a publish of a registry spec ran npm');
  assert.deepEqual(scoped.awsCalls, []);
  const readOnly = runWrapper(tokenRoot({ packagesTokenSecret: SECRET_NAME }), 'npm', ['publish']);
  assert.equal(readOnly.child && readOnly.child.hasToken, false, 'publish ran with the read token');
  assert.deepEqual(readOnly.awsCalls, []);
  for (const r of [both, scoped, readOnly]) neverLeaks(r);
});

test('REFUSE: build, test and npx next build children see NO token, and aws is never called', () => {
  const cases = [
    ['npm', ['run', 'build']],
    ['npm', ['test']],
    ['npm', ['run', 'test:unit', '--', '--watch=false']],
    ['npx', ['next', 'build']],
    ['npm', ['exec', 'next', 'build']],
  ];
  for (const [tool, args] of cases) {
    const r = runWrapper(tokenRoot(NAMES), tool, args);
    assert.equal(r.child && r.child.hasToken, false, `${tool} ${args.join(' ')} saw a token`);
    assert.deepEqual(r.awsCalls, [], `${tool} ${args.join(' ')} called aws`);
    assert.equal(r.stderr, '', `${tool} ${args.join(' ')} printed noise`);
  }
});

test('REFUSE: a NODE_AUTH_TOKEN the caller set is stripped from build and test children', () => {
  for (const [tool, args] of [['npm', ['run', 'build']], ['npm', ['test']], ['npx', ['next', 'build']]]) {
    const r = runWrapper(tokenRoot(NAMES), tool, args, { NODE_AUTH_TOKEN: 'override-token', FAKE_OVERRIDE: 'override-token' });
    assert.equal(r.child && r.child.hasToken, false, `${tool} ${args.join(' ')} kept the caller's token`);
  }
});

test('ALLOW: a token-free pack, then the one publish of that tarball gets the WRITE token, --ignore-scripts added', () => {
  const r = runWrapper(tokenRoot(NAMES), 'npm', ['publish', '--tag', 'next']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.calls.length, 2, JSON.stringify(r.calls));
  assert.equal(r.calls[0].args[0], 'pack');
  assert.equal(r.calls[0].hasToken, false, 'npm pack ran with a token');
  const [cmd, tarball, ...rest] = r.calls[1].args;
  assert.equal(cmd, 'publish');
  assert.match(tarball, /vr-token-probe-1\.0\.0\.tgz$/);
  assert.deepEqual(rest, ['--tag', 'next', '--ignore-scripts']);
  assert.equal(r.child.which, 'write');
  neverLeaks(r);
});

test('ALLOW: the caller\'s own tarball is published as is, with the write token and no pack', () => {
  const dir = tokenRoot(NAMES);
  const r = runWrapper(dir, 'npm', ['publish', 'probe-1.0.0.tgz']);
  assert.equal(r.calls.length, 1, JSON.stringify(r.calls));
  assert.deepEqual(r.calls[0].args, ['publish', path.join(dir, 'probe-1.0.0.tgz'), '--ignore-scripts']);
  assert.equal(r.child.which, 'write');
});

test('REFUSE (A5, real npm): publish-time lifecycle scripts run with NO token; only the publish has it', () => {
  // A real package whose prepublishOnly, prepare and postpack each record the token they see.
  const pkg = {
    name: 'vr-a5-probe',
    version: '1.0.0',
    scripts: {
      prepublishOnly: 'node probe.js prepublishOnly',
      prepack: 'node probe.js prepack',
      prepare: 'node probe.js prepare',
      postpack: 'node probe.js postpack',
    },
  };
  const dir = tokenRoot(NAMES, pkg);
  fs.writeFileSync(
    path.join(dir, 'probe.js'),
    "require('fs').writeFileSync(__dirname + '/seen-' + process.argv[2] + '.txt', process.env.NODE_AUTH_TOKEN || '');\n",
  );
  const r = runWrapper(dir, 'npm', ['publish', '--dry-run'], { NODE_AUTH_TOKEN: '', FAKE_OVERRIDE: '' }, awsOnlyBin);
  assert.equal(r.status, 0, `real npm publish --dry-run failed: ${r.stderr.slice(-400)}`);
  for (const name of ['prepublishOnly', 'prepack', 'prepare', 'postpack']) {
    const seen = path.join(dir, `seen-${name}.txt`);
    assert.ok(fs.existsSync(seen), `${name} never ran`);
    assert.equal(fs.readFileSync(seen, 'utf8'), '', `${name} saw a token`);
  }
  // The write token was fetched once, for the publish process alone.
  assert.deepEqual(r.awsCalls.map((c) => c[c.indexOf('--secret-id') + 1]), [WRITE_SECRET_NAME]);
  neverLeaks(r);
});

test('REFUSE (A5): a caller token is stripped from the scripts too, and --ignore-scripts skips them', () => {
  const pkg = { name: 'vr-a5-probe', version: '1.0.0', scripts: { prepublishOnly: 'node probe.js prepublishOnly' } };
  const dir = tokenRoot(NAMES, pkg);
  fs.writeFileSync(
    path.join(dir, 'probe.js'),
    "require('fs').writeFileSync(__dirname + '/seen-' + process.argv[2] + '.txt', process.env.NODE_AUTH_TOKEN || '');\n",
  );
  const withToken = runWrapper(dir, 'npm', ['publish', '--dry-run'], { NODE_AUTH_TOKEN: 'override-token', FAKE_OVERRIDE: 'override-token' }, awsOnlyBin);
  assert.equal(withToken.status, 0, withToken.stderr.slice(-400));
  assert.equal(fs.readFileSync(path.join(dir, 'seen-prepublishOnly.txt'), 'utf8'), '', 'the caller token reached prepublishOnly');
  fs.rmSync(path.join(dir, 'seen-prepublishOnly.txt'));
  const skipped = runWrapper(dir, 'npm', ['publish', '--dry-run', '--ignore-scripts'], {}, awsOnlyBin);
  assert.equal(skipped.status, 0, skipped.stderr.slice(-400));
  assert.ok(!fs.existsSync(path.join(dir, 'seen-prepublishOnly.txt')), '--ignore-scripts still ran a script');
});

test('REFUSE (A5): a failed prepublishOnly stops the publish, and the token is never fetched', () => {
  const r = runWrapper(tokenRoot(NAMES, { name: 'p', version: '1.0.0', scripts: { prepublishOnly: 'node -e "process.exit(4)"' } }), 'npm', ['publish'], {}, awsOnlyBin);
  assert.equal(r.status, 4);
  assert.deepEqual(r.awsCalls, []);
  assert.match(r.stderr, /the prepublishOnly script failed \(exit 4\); nothing was published/);
});

test('REFUSE (A5): publishing another folder or a workspace is refused, even with --ignore-scripts', () => {
  for (const args of [['publish', 'other-dir'], ['publish', '--ignore-scripts', 'other-dir'], ['publish', '--workspace', 'pkg-a'], ['publish', '--workspaces']]) {
    const r = runWrapper(tokenRoot(NAMES), 'npm', args);
    assert.equal(r.status, 1, `npm ${args.join(' ')} was not refused`);
    assert.equal(r.child, null, `npm ${args.join(' ')} ran npm`);
    assert.deepEqual(r.awsCalls, []);
    assert.match(r.stderr, /would run its scripts in the publish process/);
  }
});

test('REFUSE: publish with no packagesWriteTokenSecret key names that key and never uses the read token', () => {
  const r = runWrapper(tokenRoot({ packagesTokenSecret: SECRET_NAME }), 'npm', ['publish']);
  assert.deepEqual(r.awsCalls, []);
  assert.match(r.stderr, /has no packagesWriteTokenSecret key/);
  assert.equal(r.child.hasToken, false);
});

test('REFUSE: no packagesTokenSecret key names the key, never reaches aws, and npm runs tokenless', () => {
  const r = runWrapper(tokenRoot({ dbSecretId: 'example/other' }), 'npm', ['ci']);
  assert.deepEqual(r.awsCalls, []);
  assert.match(r.stderr, /npm-token: no NODE_AUTH_TOKEN for @hillbombcreations packages: .*has no packagesTokenSecret key/);
  assert.equal(r.child.hasToken, false);
});

test('REFUSE: no private names file at all says so and never reaches aws', () => {
  const r = runWrapper(tokenRoot(null), 'npm', ['ci']);
  assert.deepEqual(r.awsCalls, []);
  assert.match(r.stderr, /private-names\.json is missing or not JSON/);
  assert.equal(r.child.hasToken, false);
});

test('REFUSE: a secret the owners have not created yet is named as missing, and npm runs tokenless', () => {
  const r = runWrapper(tokenRoot({ packagesTokenSecret: SECRET_NAME }), 'npm', ['ci'], { FAKE_AWS_MODE: 'notfound' });
  assert.equal(r.awsCalls.length, 1);
  assert.match(r.stderr, /the shared read-only packages token secret does not exist/);
  assert.equal(r.child.hasToken, false);
});

test('REFUSE: no AWS credentials is named as the missing part', () => {
  const r = runWrapper(tokenRoot({ packagesTokenSecret: SECRET_NAME }), 'npm', ['ci'], { FAKE_AWS_MODE: 'nocreds' });
  assert.match(r.stderr, /AWS credentials: sign in with your own identity/);
  assert.doesNotMatch(r.stderr, /Unable to locate credentials/, 'the aws CLI output was echoed');
  assert.equal(r.child.hasToken, false);
});

test('REFUSE: an AWS key that was switched off is named as that, with who to ask, never as a sign-in that ran out', () => {
  const r = runWrapper(tokenRoot({ packagesTokenSecret: SECRET_NAME }), 'npm', ['ci'], { FAKE_AWS_MODE: 'deadkey' });
  assert.match(r.stderr, /the AWS key on this machine was switched off, deleted or mistyped; ask an owner for an AWS sign-in of your own, then `aws configure sso` .*Use no other key or profile meanwhile/);
  assert.doesNotMatch(r.stderr, /security token included/, 'the aws CLI output was echoed');
  assert.equal(r.child.hasToken, false);
});

test('ALLOW: a session that ran out still says to sign in again, never that a key was switched off', () => {
  for (const mode of ['expired', 'nosso', 'nologin']) {
    const r = runWrapper(tokenRoot({ packagesTokenSecret: SECRET_NAME }), 'npm', ['ci'], { FAKE_AWS_MODE: mode });
    assert.match(r.stderr, /AWS credentials: sign in with your own identity \(`aws sso login`/, mode);
    assert.doesNotMatch(r.stderr, /switched off/, mode);
    assert.equal(r.child.hasToken, false);
  }
});

test('REFUSE: a secret with no NODE_AUTH_TOKEN key is named, and npm runs tokenless', () => {
  const r = runWrapper(tokenRoot({ packagesTokenSecret: SECRET_NAME }), 'npm', ['ci'], { FAKE_AWS_MODE: 'nokey' });
  assert.match(r.stderr, /the shared read-only packages token secret has no NODE_AUTH_TOKEN key/);
  assert.equal(r.child.hasToken, false);
});

test('REFUSE: a secret name with shell metacharacters never reaches aws', () => {
  const r = runWrapper(tokenRoot({ packagesTokenSecret: 'x & echo pwned' }), 'npm', ['ci']);
  assert.deepEqual(r.awsCalls, []);
  assert.match(r.stderr, /packagesTokenSecret value is not a valid Secrets Manager name/);
});

test('REFUSE: with no clone root the wrapper says so and never reaches aws', () => {
  const lone = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-npm-noroot-'));
  try {
    const r = runWrapper(lone, 'npm', ['ci']);
    assert.deepEqual(r.awsCalls, []);
    assert.match(r.stderr, /no Vivreal clone root/);
    assert.equal(r.child.hasToken, false);
  } finally {
    fs.rmSync(lone, { recursive: true, force: true });
  }
});

test('repos-root.cjs copies in vivreal-workflow and vivreal-db-explorer are byte-identical', () => {
  const here = fs.readFileSync(path.join(__dirname, 'repos-root.cjs'));
  const there = fs.readFileSync(path.join(__dirname, '..', '..', 'vivreal-db-explorer', 'scripts', 'repos-root.cjs'));
  assert.ok(here.length > 0);
  assert.ok(here.equals(there), 'the two repos-root.cjs copies differ; copy the workflow one over the other');
  // Both are vivreal-hq's packages/fleet-ops/lib/repos-root.js, vendored byte-identical (its sha256,
  // with line endings as committed). Re-vendor both copies and move this pin when hq changes it.
  const VENDORED_SHA256 = '9ff838579cda51909986ff950d93b0dee082e6c5b5be70645513c3710cbbf13d';
  const lf = here.toString('utf8').replace(/\r\n/g, '\n');
  assert.equal(require('node:crypto').createHash('sha256').update(lf).digest('hex'), VENDORED_SHA256);
});
