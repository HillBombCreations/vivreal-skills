// PreToolUse on the subagent tool. hooks.json matches `Agent|Task`: `Agent` is the tool's
// current name, and `Task` is its name on older Claude Code clients, kept so the guard still
// fires there. Inside a Vivreal checkout only (DC2, the same scope the session hook uses), a
// general-purpose dispatch whose description starts with a routed keyword is denied with the
// owning agent named. A description starting "[gp]" passes, as does every named subagent_type
// except one: a named `vivreal-principal:coder` dispatch in a repository whose code route names a
// specialist coder (`portal-coder`, `sites-coder`) is denied with that specialist named (process
// tune-up design section 6). For a named coder the guard judges the session's repo AND the repos
// the dispatch names (skills review pass 1 N-1: from an hq main thread a renderer coder was never
// refused): a routed repo named in the description, and the repo of each `_wt/<name>` worktree the
// prompt names (by its git origin). Repo names in the prompt's body are not read: a coder brief
// lists callers in other repos. The plugin installs at user scope, so outside Vivreal it stays
// silent. Fails open on any error.
const fs = require('fs');
const path = require('path');
const { loadRoutes, vivrealRepoOf, routeForWord } = require('./routes-lib.cjs');
const { resolveReposRoot } = require('./repos-root.cjs');

const CODER = /^(?:vivreal-principal:)?coder$/;
const WORKTREE = /(?:^|[\s'"`(=])[^\s'"`]*?[/\\]_wt[/\\]([A-Za-z0-9._-]+)/g;
const MAX_WORKTREES = 5;

/** The repos a coder dispatch names: routed repos in its description, and its prompt's `_wt/<name>` worktrees. */
function namedRepos(ti, routes, cwd) {
  const out = new Set();
  const desc = String(ti.description || '').toLowerCase();
  for (const r of routes) {
    if (r.repo === '*') continue;
    const name = r.repo.toLowerCase();
    let at = desc.indexOf(name);
    while (at >= 0) {
      const before = desc[at - 1] || ' ';
      const after = desc[at + name.length] || ' ';
      if (!/[\w-]/.test(before) && !/[\w-]/.test(after)) out.add(r.repo);
      at = desc.indexOf(name, at + 1);
    }
  }
  const { root } = resolveReposRoot({ env: process.env, starts: [cwd] });
  if (!root) return out;
  const seen = new Set();
  for (const m of String(ti.prompt || '').matchAll(WORKTREE)) {
    if (seen.size >= MAX_WORKTREES) break;
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    const repo = vivrealRepoOf(path.join(root, '_wt', m[1]));
    if (repo) out.add(repo);
  }
  return out;
}

try {
  const data = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  const ti = data.tool_input || {};
  const type = String(ti.subagent_type || '').trim();
  const namedCoder = CODER.test(type);
  if (type && type !== 'general-purpose' && !namedCoder) process.exit(0);
  const desc = String(ti.description || '').trim();
  if (!namedCoder && /^\[gp\]/i.test(desc)) process.exit(0);
  const cwd = data.cwd || process.cwd();
  const here = vivrealRepoOf(cwd);
  const routes = loadRoutes();
  const repos = namedCoder ? [...new Set([here, ...namedRepos(ti, routes, cwd)].filter(Boolean))] : [here].filter(Boolean);
  if (repos.length === 0) process.exit(0);
  // Letters, digits and hyphens, the keyword shape check-definitions R13 enforces ("ga4").
  const first = (desc.match(/^[A-Za-z][A-Za-z0-9-]*/) || [''])[0];
  const judged = repos.map((r) => ({ repo: r, route: routeForWord(routes, first, r, desc) })).filter((x) => x.route);
  // A named coder passes unless a judged repo's own route hands that work to a specialist coder.
  const special = judged.find((x) => x.route.repo !== '*' && /-coder$/.test(x.route.agent));
  const hit = namedCoder ? special : judged[0];
  if (!hit) process.exit(0);
  const { repo, route } = hit;
  const reason = namedCoder
    ? `Route this to ${route.agent} (${route.task}): ${repo} code belongs to that specialist, not vivreal-principal:coder.`
    : `Route this to ${route.agent} (${route.task}). ` +
      'If no Vivreal agent owns it, re-dispatch with the description starting "[gp]".';
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
    }),
  );
} catch {
  /* fail open: the guard is advice with teeth, never a reason a dispatch cannot run */
}
process.exit(0);
