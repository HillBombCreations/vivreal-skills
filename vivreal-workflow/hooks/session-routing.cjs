// SessionStart: inside a Vivreal checkout, print who owns which task in this repo, where the
// dispatch template and the owner rules live, and a names-only doctor line. Elsewhere it prints
// nothing. Never blocks: always exits 0.
//
// Zero configuration: when Claude Code offers CLAUDE_ENV_FILE, this hook appends, for the Bash
// commands of the session (subagents included), each line below only when the file does not
// already hold it (SessionStart fires again at every compaction; release E, L-E-05):
//   - `export VIVREAL_REPOS='<root>'`, derived by repos-root.cjs (vendored byte-identical from
//     vivreal-hq), only when VIVREAL_REPOS is NOT already set (a set value is the user's override;
//     a wrong one is refused and reported, never replaced);
//   - `npm` and `npx` shell functions, always, that run them through npm-token.cjs. It gives the
//     shared read-only packages token (from AWS, with the user's own sign-in) only to install and
//     read commands, the write token only to the upload of `npm publish` (never its lifecycle
//     scripts), and strips NODE_AUTH_TOKEN from every
//     other command, a caller's own included (owners, 2026-11-04). This hook writes no token: the
//     env file holds only the function text. The wrapper never prints a token or writes one to a
//     file; the npm child that receives one, and its install scripts, can read their environment.
// PowerShell commands get none of this (Claude Code passes them no path-valued variable and no
// functions), so agents use the Bash tool for repo work.
const fs = require('fs');
const path = require('path');
const { loadRoutes, vivrealRepoOf, routesFor, TEMPLATE_PATH } = require('./routes-lib.cjs');
const { resolveReposRoot } = require('./repos-root.cjs');

const MAX_LINES = 40;

/** Forward slashes, so the value reads the same in Git Bash, on macOS and on Linux. */
function forwardSlashes(p) {
  return String(p).split(path.sep).join('/');
}

/** POSIX single-quote a value for an `export` line. */
function shQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

// Shell text, appended verbatim: npm and npx run through the token wrapper beside this file.
const WRAPPER = path.join(__dirname, 'npm-token.cjs').split(path.sep).join('/');
const NPM_FUNCTIONS = ['npm', 'npx'].map((tool) => `${tool}() { node ${shQuote(WRAPPER)} ${tool} "$@"; }`);

/** The lines this session should append to CLAUDE_ENV_FILE; empty when nothing is needed. */
function envFileLines(env, resolved) {
  const lines = [];
  if (!env.VIVREAL_REPOS && resolved.root) lines.push(`export VIVREAL_REPOS=${shQuote(forwardSlashes(resolved.root))}`);
  lines.push(...NPM_FUNCTIONS);
  return lines;
}

/**
 * Appends to the env file only the lines it does not already hold, so a SessionStart that fires
 * again (every compaction does) leaves one copy (release E, L-E-05: about 29 compactions left 58
 * copies, 7,134 bytes, and the Bash tool then refused every command). A missing file counts as
 * empty. Any other read error throws, so the caller writes nothing rather than append blind.
 */
function appendMissingLines(file, lines) {
  let current = '';
  try {
    current = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const present = new Set(current.split(/\r?\n/));
  const missing = lines.filter((line) => !present.has(line));
  if (!missing.length) return;
  // A file whose last line has no newline would otherwise glue the first new line onto it.
  const lead = current && !current.endsWith('\n') ? '\n' : '';
  fs.appendFileSync(file, lead + missing.join('\n') + '\n');
}

function doctorLine(env, resolved, exported) {
  let repos;
  if (env.VIVREAL_REPOS) {
    repos = resolved.root ? 'set (override)' : `set but REFUSED (${resolved.reason})`;
  } else if (resolved.root) {
    repos = `derived from ${forwardSlashes(resolved.from)}${exported ? ', exported to Bash' : ''}`;
  } else {
    repos = 'NOT FOUND (open the session inside a Vivreal clone)';
  }
  let token;
  const scope = 'install and read commands only, publish gets the write token, others none';
  // Release D, L-D-03: the functions run only where npm is the command word. A program in front of
  // it execs the npm binary with no token, and the E401 that follows was read as a dead token.
  const reach = 'only where npm is the command word itself: behind timeout, env, xargs or bash -c npm runs with no token, so an E401 there proves nothing about the token';
  if (!exported) token = 'MISSING (no CLAUDE_ENV_FILE this session)';
  else if (env.NODE_AUTH_TOKEN) token = `set (override; ${scope}), ${reach}`;
  else token = `read-only packages token from AWS per npm call in Bash (${scope}), ${reach}`;
  return `Doctor: VIVREAL_REPOS ${repos}, NODE_AUTH_TOKEN ${token}`;
}

function main() {
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  } catch {
    data = {};
  }
  const env = process.env;
  const cwd = data.cwd || process.cwd();
  const repo = vivrealRepoOf(cwd, env);
  if (!repo) return;

  const resolved = resolveReposRoot({ env, starts: [cwd] });
  let exported = false;
  if (env.CLAUDE_ENV_FILE) {
    const lines = envFileLines(env, resolved);
    if (lines.length) {
      try {
        appendMissingLines(env.CLAUDE_ENV_FILE, lines);
        exported = true;
      } catch {
        exported = false;
      }
    }
  }

  const rows = routesFor(loadRoutes(), repo);
  const tail = [
    `Dispatch template: ${TEMPLATE_PATH}`,
    'Owner rules: printed by the shared-rules hook; the book is $VIVREAL_REPOS/_wt/hq-main/docs/standards/process.md',
    doctorLine(env, resolved, exported),
  ];
  const head = [`Vivreal routing for ${repo} (dispatch the owner, general-purpose only when none fits):`];
  const room = MAX_LINES - head.length - tail.length;
  const body = rows.slice(0, room).map((r) => `- ${r.task}: ${r.agent}${r.note ? ` (${r.note})` : ''}`);
  process.stdout.write([...head, ...body, ...tail].join('\n') + '\n');
}

if (require.main === module) {
  try {
    main();
  } catch {
    /* fail open: a routing hint is never worth a broken session */
  }
  process.exit(0);
}

module.exports = { envFileLines, shQuote, NPM_FUNCTIONS };
