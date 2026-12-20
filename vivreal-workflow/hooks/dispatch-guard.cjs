// PreToolUse on the subagent tool. hooks.json matches `Agent|Task`: `Agent` is the tool's
// current name, and `Task` is its name on older Claude Code clients, kept so the guard still
// fires there. Inside a Vivreal checkout only (DC2, the same scope the session hook uses), a
// general-purpose dispatch whose description starts with a routed keyword is denied with the
// owning agent named. A description starting "[gp]" passes, as does every named subagent_type
// except one: a named `vivreal-principal:coder` dispatch in a repository whose code route names a
// specialist coder (`portal-coder`, `sites-coder`) is denied with that specialist named (process
// tune-up design section 6). For a named coder the guard judges the session folder's repo AND the
// brief's own worktree (skills review pass 1 N-1: from an hq main thread a renderer coder was never
// refused), and nothing else (pass 2 B-13, main-thread ruling 2026-12-20T20:13:58Z): the brief's own
// worktree is the first `_wt/<name>` path in its Worktree section, a line starting `Worktree:` (list,
// heading and bold markers allowed) or the first line under a `Worktree` heading, judged by its git
// origin. Read worktrees a brief cites elsewhere, as dispatch-template field (7) asks, and repo names
// in the description or body never refuse. The plugin installs at user scope, so outside Vivreal it
// stays silent. Fails open on any error.
const fs = require('fs');
const path = require('path');
const { loadRoutes, vivrealRepoOf, routeForWord } = require('./routes-lib.cjs');
const { resolveReposRoot } = require('./repos-root.cjs');

const CODER = /^(?:vivreal-principal:)?coder$/;
// `Worktree` as a whole word followed by a colon (pass 3 B-19: `Worktrees to read:` and `Worktree
// hygiene:` lines are not the brief's own worktree), or a heading that reads `Worktree` and nothing else.
const WORKTREE_LINE = /^\s*(?:[-*>]\s*)?(?:#{1,6}\s*)?(?:\*\*|__)?worktree\b(?:\*\*|__)?\s*:(.*)$/i;
const WORKTREE_HEADING = /^\s*#{1,6}\s*worktree\s*$/i;
const WT_PATH = /[/\\]_wt[/\\]([A-Za-z0-9._-]+)/;

/** The `_wt/<name>` the brief's own Worktree section names, or null. */
function briefWorktree(prompt) {
  const lines = String(prompt || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(WORKTREE_LINE);
    if (m) {
      const inline = m[1].match(WT_PATH);
      return inline ? inline[1] : null;
    }
    if (!WORKTREE_HEADING.test(lines[i])) continue;
    // A `Worktree` heading: its first non-empty line.
    const next = lines.slice(i + 1).find((l) => l.trim());
    const below = next && next.match(WT_PATH);
    return below ? below[1] : null;
  }
  return null;
}

/** The repo of the brief's own worktree, by its git origin, or null. */
function briefRepo(ti, cwd) {
  const name = briefWorktree(ti.prompt);
  if (!name) return null;
  const { root } = resolveReposRoot({ env: process.env, starts: [cwd] });
  return root ? vivrealRepoOf(path.join(root, '_wt', name)) : null;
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
  const repos = namedCoder ? [...new Set([here, briefRepo(ti, cwd)].filter(Boolean))] : [here].filter(Boolean);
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
