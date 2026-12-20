'use strict';
// PreToolUse rail for the white-hat agent only (agent_type `vivreal-principal:white-hat`; process
// tune-up design section 5, review-1 B-6, skills review passes 1 and 2). A plugin subagent's own
// frontmatter `hooks` are ignored by Claude Code, so the rail is this vivreal-workflow hook keyed on
// the agent type, which the hook input carries inside a subagent (`agent_type`, pinned by
// fixtures/pretooluse-recorded.json). Every other caller, the main thread included, passes untouched.
//
// An ALLOWLIST (main-thread ruling 2026-12-20T20:13:58Z on skills review pass 2 B-10 to B-12): a
// deny-list of tools and forms kept missing new ones, so a shell command now runs only when EVERY
// segment (split on ; && || | and newlines, outside quotes) matches one named shape below, and the
// whole command is refused otherwise. It guards against accidental calls; a deliberate rephrase of
// an allowed shape is the charter's to forbid ("I never rephrase a command to get around it").
//
// Refused before any shape is read: `$(`, backticks, any `$` expansion but `$VIVREAL_REPOS`, a
// subshell or process substitution, a background `&`, a heredoc, a redirection to or from a file
// (only `2>&1`, `>&2` and an unquoted `/dev/null` pass), a brace expansion, a carriage return, an
// unclosed quote, and a command naming the external-targets file. A backslash-newline is joined, as
// bash joins it. Every PowerShell call is refused.
//
// The shapes (the first word, by its base name, decides; `.exe` ignored):
//   cd <dir>, pwd                      where the command runs (the owner-checkout guard needs `cd`)
//   ls, cat, head, wc, grep            read-only file tools, any arguments
//   tail                               without -f, -F or --follow
//   rg                                 without --pre or --hostname-bin (they run a program)
//   sed -n '<a>[,<b>]p' [files]        a line range only
//   find                               without -exec, -execdir, -ok, -okdir, -delete, -fprint*, -fls
//   jq                                 without -f/--from-file and with no `env` or `$ENV` in the filter
//   git [-C <dir>] [--no-pager] <log|show|diff|status|rev-parse|ls-files|ls-remote|blame|grep|fetch>
//                                      no -c, --output, --ext-diff, --textconv, --open-files-in-pager,
//                                      --upload-pack (or a 3-letter prefix of one), no short cluster
//                                      with O; a remote is a name, never a URL or path; fetch only in a
//                                      _wt/ worktree
//   git cat-file -e|-t <object>        the existence and type checks, nothing else
//   curl                               GET, HEAD or OPTIONS only (-X, or -G with -d/--data-urlencode for
//                                      a query), the options listed in CURL_FLAGS and CURL_VALUE only (no
//                                      -o, -L, proxy, resolve, connect-to, config, -K, @file), and every
//                                      URL an http or https URL with no user part to localhost,
//                                      127.0.0.1, ::1 or an exact host in a current owner-approved
//                                      external-targets file
//   node <file> [args]                 no node flags; the B-1 script check below
//   aws [--region|--profile|--output|--query <v>] <service> <describe-|get-|list-|head-|batch-get-...>
//                                      no --endpoint-url, --debug or --with-decryption, nor a prefix of
//                                      one; not s3api get-object (a file write) or a secret or credential
//                                      read (AWS_REFUSED_OP)
//   gh api <endpoint>                  GET only: -X/--method GET, -H, -q/--jq, -t/--template, -i,
//                                      --paginate, --slurp, --cache, --verbose; never graphql or a URL
//   gh pr view|diff|list, gh issue view|list, gh run view|list   without -w/--web
//   date                               without -s/--set
//   echo, printf                       to stdout (redirection is refused above)
//
// The B-1 script check (`node <file>`, and the row script hq's `walk/run.js` runs): the script sits
// under `$VIVREAL_REPOS/_ops/<release>/security/` or `_ops/<release>/walk/`, is JS or TS, imports
// `openGuardedRequest` from `./harness.mts`, and every code file in its folder (as run.js's own audits
// read it) imports only network-free node built-ins, a sibling `./<file>` or the walk harness's
// `lib.mts`, and uses no fetch, browser network API, global object by name, process binding,
// getBuiltinModule, eval, Function or constructor call, computed import, unicode or hex escape, or
// the external-targets file's name. A Write, Edit or NotebookEdit lands only under those two folders,
// and never on an external-targets file.
//
// The external-targets file: `$VIVREAL_REPOS/_ops/<release>/security/external-targets.json`, JSON
// `{ hosts: [...], go: "<the owner's exact words> from <Justin|Hunter>, <ISO UTC time>", expiresAt:
// "<ISO UTC time>" }`, judged exactly as hq's request-guard.js `loadExternalTargets` judges it (B-9;
// both test suites read the same table, white-hat-targets-cases.json): hosts are DNS names only,
// compared lowercase after removing one trailing dot, exact match (no wildcard, no suffix); one IP
// literal (v4 or v6, bracketed or not) or one invalid host makes the whole file approve nothing;
// the GO's time is not in the future; expiresAt is ISO UTC and in the future. Other keys are ignored.
//
// Fails open only before it knows the agent (an unreadable payload); once the caller is the
// white-hat, its own error refuses the call.
const fs = require('fs');
const net = require('net');
const path = require('path');
const { fileURLToPath } = require('url');

const AGENT = /^(?:vivreal-principal:)?white-hat$/;
const TARGETS_FILE = 'external-targets.json';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const slash = (p) => String(p).replace(/\\/g, '/');
const WIN = process.platform === 'win32';
const GUARD_HINT = 'send it through the walk harness\'s guarded request context (openGuardedRequest, packages/fleet-ops/e2e-local/walk/request-guard.js), as a fixture the brief names';

// ---------------------------------------------------------------- the lexer

class Refuse extends Error {}

/**
 * The command's segments, each `{ words }`, split on ; && || | and newlines outside quotes. Throws
 * Refuse on any form the allowlist never reads: an expansion but $VIVREAL_REPOS, backticks, a
 * subshell, a background &, a heredoc, a file redirection, an unclosed quote.
 */
function lex(command, root) {
  const s = String(command);
  const segments = [];
  let words = [];
  let word = null;
  let quote = '';
  // Brace expansion (pass 3 B-14): an unquoted `{` whose word holds an unquoted `,` or `..` before
  // its `}` is one bash expands into several words the rail never read. `{owner}` passes.
  let brace = 0; // 0 none, 1 an unquoted `{` open, 2 open with a list or range inside
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
    brace = 0;
  };
  const endSegment = (op) => {
    endWord();
    if (words.length === 0 && op !== ';') throw new Refuse(`an empty command beside ${op}`);
    if (words.length) segments.push({ words });
    words = [];
  };
  const expand = (i) => {
    const m = s.slice(i).match(/^\$(?:\{VIVREAL_REPOS\}|VIVREAL_REPOS(?![\w]))/);
    if (!m) throw new Refuse(`a $ expansion (${s.slice(i, i + 12)}...), which can hide what runs or where it goes; only $VIVREAL_REPOS is read`);
    if (!root) throw new Refuse('$VIVREAL_REPOS with no clone folder found');
    word = (word || '') + slash(root);
    return i + m[0].length - 1;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote === "'") {
      if (c === "'") quote = '';
      else word += c;
      continue;
    }
    if (quote === '"') {
      if (c === '"') quote = '';
      else if (c === '`') throw new Refuse('backticks');
      else if (c === '$') i = expand(i);
      else if (c === '\\' && s[i + 1] === '\n') i++; // a line continuation: bash drops both (B-14)
      else if (c === '\\' && i + 1 < s.length && '$`"\\'.includes(s[i + 1])) word += s[++i];
      else word += c;
      continue;
    }
    if (c === '\r') throw new Refuse('a carriage return outside quotes, which Git Bash drops, joining the lines around it');
    if (c === '{') {
      brace = 1;
      word = (word || '') + c;
      continue;
    }
    if (brace && (c === ',' || (c === '.' && s[i + 1] === '.'))) brace = 2;
    if (c === '}' && brace === 2) throw new Refuse('a brace expansion ({a,b} or {a..b}), which bash turns into words the rail never read');
    if (c === '}') brace = 0;
    if (c === ' ' || c === '\t') {
      endWord();
    } else if (c === '\n' || c === ';') {
      endSegment(';');
    } else if (c === '&') {
      if (s[i + 1] === '&') {
        endSegment('&&');
        i++;
      } else if (s[i + 1] === '>') {
        endWord();
        i = redirect(s, i + 1, '&');
      } else {
        throw new Refuse('a background &');
      }
    } else if (c === '|') {
      if (s[i + 1] === '|') {
        endSegment('||');
        i++;
      } else if (s[i + 1] === '&') {
        throw new Refuse('|&');
      } else {
        endSegment('|');
      }
    } else if (c === '>' || c === '<') {
      // A word of digits right before is the descriptor (`2>&1`), not an argument.
      if (word !== null && /^\d+$/.test(word)) word = null;
      else endWord();
      i = redirect(s, i, '');
    } else if (c === '(' || c === ')') {
      throw new Refuse('a subshell');
    } else if (c === '`') {
      throw new Refuse('backticks');
    } else if (c === '$') {
      i = expand(i);
    } else if (c === "'" || c === '"') {
      quote = c;
      word = word || '';
    } else if (c === '\\') {
      if (s[i + 1] === '\r') throw new Refuse('an escaped carriage return');
      if (s[i + 1] === '\n') i++; // a line continuation: bash drops both and joins the word (B-14)
      else word = (word || '') + (s[i + 1] === undefined ? '' : s[++i]);
    } else if (c === '#' && word === null) {
      while (i + 1 < s.length && s[i + 1] !== '\n') i++;
    } else {
      word = (word || '') + c;
    }
  }
  if (quote) throw new Refuse('an unclosed quote');
  endSegment(';');
  return segments;
}

/** Reads one redirection at `i` (a > or <); returns the index of its last character. */
function redirect(s, i, prefix) {
  const op = s.slice(i).match(/^(?:>>|>&|>\||<<|<&|<\(|>\(|>|<)/)[0];
  if (op === '<<' || op === '<(' || op === '>(') throw new Refuse(`${prefix}${op}, a heredoc or process substitution`);
  let j = i + op.length;
  while (s[j] === ' ' || s[j] === '\t') j++;
  let target = '';
  while (j < s.length && !/[\s;&|<>()]/.test(s[j])) target += s[j++];
  // Exactly `/dev/null`, `1` or `2`, with no quote (pass 3 B-15): a quote here would flip the
  // lexer's quote state against bash's and hide a segment inside what looks like one word.
  const ok = (op === '>&' && /^[12]$/.test(target)) || (target === '/dev/null' && op !== '<&' && op !== '>&');
  if (!ok) throw new Refuse(`a redirection ${prefix}${op}${target}: the white-hat's shell never writes or reads a file through a redirect`);
  return j - 1;
}

const nameOf = (w) => slash(w).replace(/^.*\//, '').toLowerCase().replace(/\.exe$/, '');

// ---------------------------------------------------------------- shapes

const isFlag = (a) => a.startsWith('-');

/** A curl or gh URL's target: `{ host, local }` when allowed, or `{ why }`. */
function urlTarget(u, approved) {
  const m = String(u).match(/^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)(.*)$/i);
  if (!m) return { why: `${u} is not an http or https URL` };
  if (!/^https?$/i.test(m[1])) return { why: `the ${m[1]} scheme in ${u} (http and https only)` };
  if (m[2].includes('@')) return { why: `a user part in ${u}, which hides the host` };
  let host;
  const bracketed = m[2].match(/^\[([^\]]+)\](?::\d{1,5})?$/);
  const plain = m[2].match(/^([a-z0-9.-]+)(?::\d{1,5})?$/i);
  if (bracketed) host = bracketed[1].toLowerCase();
  else if (plain) host = plain[1].toLowerCase().replace(/\.$/, '');
  else return { why: `a host the rail cannot read in ${u}` };
  if (LOCAL_HOSTS.has(host)) return { host, local: true };
  if (approved.has(host)) return { host, local: false };
  return { why: `a request to ${host}, which is not localhost, 127.0.0.1 or ::1 and not in a current owner-approved external-targets file ($VIVREAL_REPOS/_ops/<release>/security/external-targets.json)` };
}

const CURL_FLAGS = new Set([
  '-s', '--silent', '-S', '--show-error', '-I', '--head', '-i', '--include', '-v', '--verbose', '-k', '--insecure',
  '-f', '--fail', '--fail-with-body', '-G', '--get', '--compressed', '-4', '-6', '--ipv4', '--ipv6', '--http1.1',
  '--http2', '-N', '--no-buffer', '-g', '--globoff', '-q', '--disable', '--no-progress-meter',
]);
const CURL_VALUE = new Set([
  '-H', '--header', '-X', '--request', '-w', '--write-out', '-m', '--max-time', '--connect-timeout', '-A',
  '--user-agent', '-e', '--referer', '-b', '--cookie', '--url', '-d', '--data', '--data-urlencode',
]);
const CURL_SHORT_FLAGS = new Set('sSIivkfGN46gq'.split(''));
const CURL_SHORT_VALUE = new Set('HXwmAebd'.split(''));
const READ_METHOD = /^(?:GET|HEAD|OPTIONS)$/i;

function curlShape(args, ctx) {
  const urls = [];
  const methods = [];
  let body = '';
  let get = false;
  let positional = false;
  const take = (opt, value) => {
    if (value === undefined) throw new Refuse(`curl ${opt} with no value`);
    if (opt === '-X' || opt === '--request') methods.push(value);
    else if (opt === '--url') urls.push(value);
    else if (opt === '-G' || opt === '--get') get = true;
    else if (['-d', '--data', '--data-urlencode'].includes(opt)) {
      if (value.startsWith('@') || (opt === '--data-urlencode' && /^[^=]*@/.test(value))) throw new Refuse(`curl ${opt} ${value}, a body read from a file`);
      body = body || opt;
    } else if ((opt === '-w' || opt === '--write-out') && /%output\{/i.test(value)) {
      throw new Refuse('curl --write-out %output{...}, a file write');
    }
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (positional || !isFlag(a) || a === '-') {
      urls.push(a);
      continue;
    }
    if (a === '--') {
      positional = true;
      continue;
    }
    const eq = a.match(/^(--[\w.-]+)=(.*)$/);
    if (eq) {
      if (!CURL_VALUE.has(eq[1])) throw new Refuse(`curl ${eq[1]} is not on the allowlist`);
      take(eq[1], eq[2]);
    } else if (CURL_FLAGS.has(a)) {
      if (a === '-G' || a === '--get') get = true;
    } else if (CURL_VALUE.has(a)) {
      take(a, args[++i]);
    } else if (/^-[A-Za-z0-9]{2,}/.test(a)) {
      // A short cluster: flags, then at most one option that takes the rest or the next word.
      for (let c = 1; c < a.length; c++) {
        const ch = a[c];
        if (CURL_SHORT_FLAGS.has(ch)) {
          if (ch === 'G') get = true;
          continue;
        }
        if (!CURL_SHORT_VALUE.has(ch)) throw new Refuse(`curl -${ch} (in ${a}) is not on the allowlist`);
        take(`-${ch}`, a.slice(c + 1) || args[++i]);
        break;
      }
    } else {
      throw new Refuse(`curl ${a} is not on the allowlist`);
    }
  }
  if (urls.length === 0) throw new Refuse('curl with no URL');
  let local = true;
  for (const u of urls) {
    const t = urlTarget(u, ctx.approved);
    if (t.why) throw new Refuse(t.why);
    if (!t.local) local = false;
  }
  const where = local ? 'the local stack' : 'an owner-approved production host';
  const bad = methods.find((x) => !READ_METHOD.test(x));
  const write = bad !== undefined ? `method ${bad}` : body && !(get && methods.every((x) => /^GET$/i.test(x))) ? `a body (${body})` : '';
  if (write) {
    throw new Refuse(`a shell request to ${where} that is not a GET, HEAD or OPTIONS (${write}). The local stack writes the production database (P-local-stack-real-posts), production checks are read only (EXTERNAL mode, O-1c), and a shell request skips the guard: ${GUARD_HINT}`);
  }
}

const GIT_READS = new Set(['log', 'show', 'diff', 'status', 'rev-parse', 'ls-files', 'ls-remote', 'blame', 'grep', 'fetch', 'cat-file']);
const GIT_REFUSED_ARG = /^(?:--output(?:=|$)|--ext-diff$|--textconv$|-O|--open-files-in-pager|--upload-pack|--exec(?:=|$)|--receive-pack)/;
// git and aws-cli both take a unique prefix of a long option (`--open=` is `--open-files-in-pager=`),
// so a `--x` that starts one of these is that option: 3 or more letters for git (pass 3 B-16), any
// for aws, whose three have no harmless prefix (B-17).
const GIT_REFUSED_LONG = ['--open-files-in-pager', '--upload-pack', '--exec', '--receive-pack', '--output', '--ext-diff', '--textconv'];
const AWS_REFUSED_LONG = ['--endpoint-url', '--debug', '--with-decryption'];
function prefixOf(arg, longs, min) {
  const name = String(arg).split('=')[0];
  return new RegExp(`^--[^-]{${min}}`).test(name) && longs.some((l) => l.startsWith(name));
}
// git fetch and ls-remote options that take the next word as their value, so the remote is found.
const GIT_REMOTE_VALUE = new Set(['--depth', '--deepen', '--shallow-since', '--shallow-exclude', '-j', '--jobs', '--negotiation-tip', '-o', '--server-option', '--filter', '--refmap', '--sort', '--recurse-submodules-default', '--submodule-prefix']);

function gitShape(args, ctx) {
  let dir = ctx.dir;
  let i = 0;
  for (; i < args.length && isFlag(args[i]); i++) {
    if (args[i] === '-C') dir = resolvePath(args[++i] || '', dir, ctx.root);
    else if (args[i] !== '--no-pager') throw new Refuse(`git ${args[i]} before the subcommand is not on the allowlist`);
  }
  const sub = args[i];
  if (!GIT_READS.has(sub)) throw new Refuse(`git ${sub || '(no subcommand)'} is not a read on the allowlist (log, show, diff, status, rev-parse, ls-files, ls-remote, blame, grep, fetch, cat-file -e|-t)`);
  const rest = args.slice(i + 1);
  // cat-file only as the existence and type checks verification needs: one of -e or -t, one object.
  if (sub === 'cat-file' && !(rest.length === 2 && (rest[0] === '-e' || rest[0] === '-t') && !isFlag(rest[1]))) {
    throw new Refuse(`git cat-file ${rest.join(' ')}: only git cat-file -e <object> and git cat-file -t <object> are on the allowlist`);
  }
  const bad = rest.find((a) => GIT_REFUSED_ARG.test(a) || prefixOf(a, GIT_REFUSED_LONG, 3) || /^-[^-]*O/.test(a));
  if (bad) throw new Refuse(`git ${sub} ${bad}, which writes a file or runs a program`);
  if (sub === 'ls-remote' || sub === 'fetch') {
    const url = rest.find((a) => !isFlag(a) && /:\/\/|@|:/.test(a));
    if (url) throw new Refuse(`git ${sub} ${url}: a remote is named, never a URL`);
    let remote;
    for (let j = 0; j < rest.length && remote === undefined; j++) {
      if (rest[j] === '--') remote = rest[j + 1];
      else if (GIT_REMOTE_VALUE.has(rest[j])) j++;
      else if (!isFlag(rest[j])) remote = rest[j];
    }
    if (remote !== undefined && (remote === '.' || remote === '..' || /[/\\]/.test(remote))) {
      throw new Refuse(`git ${sub} ${remote}: a remote is named, never a path`);
    }
  }
  if (sub === 'fetch') {
    const wt = ctx.root && realOr(path.join(ctx.root, '_wt'));
    const real = dir && realOr(dir);
    if (!wt || !real || !under(real, wt)) throw new Refuse('git fetch outside a $VIVREAL_REPOS/_wt/ worktree');
  }
}

const AWS_READ_OP = /^(?:(?:describe|get|list|head)-[a-z0-9-]+|batch-get-[a-z0-9-]+)$/;
const AWS_GLOBAL_VALUE = new Set(['--region', '--profile', '--output', '--query']);
const AWS_GLOBAL_FLAG = new Set(['--no-cli-pager', '--no-paginate']);
const AWS_REFUSED_ARG = /^--(?:endpoint-url|debug|with-decryption)(?:=|$)/;
const AWS_REFUSED_OP = new Set([
  'secretsmanager get-secret-value', 's3api get-object', 's3api get-object-torrent',
  // Reads that print a secret or a credential (pass 3 B-17, P-no-secrets).
  'secretsmanager batch-get-secret-value', 'sts get-session-token', 'sts get-federation-token', 'ecr get-login-password',
  'ecr get-authorization-token', 'ecr-public get-login-password', 'ecr-public get-authorization-token',
  'codeartifact get-authorization-token',
]);

function awsShape(args) {
  const abbreviated = args.find((a) => prefixOf(a, AWS_REFUSED_LONG, 1));
  if (abbreviated) throw new Refuse(`aws ${abbreviated}, which aws-cli reads as ${AWS_REFUSED_LONG.find((l) => l.startsWith(abbreviated.split('=')[0]))}`);
  const pos = [];
  let i = 0;
  for (; i < args.length && pos.length < 2; i++) {
    const a = args[i];
    if (AWS_GLOBAL_VALUE.has(a)) i++;
    else if (AWS_GLOBAL_FLAG.has(a)) continue;
    else if (isFlag(a)) throw new Refuse(`aws ${a} before the operation is not on the allowlist`);
    else pos.push(a.toLowerCase());
  }
  if (pos.length < 2) throw new Refuse('an aws call with no service and operation the rail can read');
  const [service, op] = pos;
  if (!AWS_READ_OP.test(op)) throw new Refuse(`a mutating AWS call, or one it cannot read as a read (${service} ${op}); the white-hat runs only describe-, get-, list-, head- and batch-get- operations, with --query naming the fields`);
  if (AWS_REFUSED_OP.has(`${service} ${op}`)) throw new Refuse(`aws ${service} ${op}, which prints a secret or writes a file`);
  const bad = args.slice(i).find((a) => AWS_REFUSED_ARG.test(a));
  if (bad) throw new Refuse(`aws ${bad} is not on the allowlist`);
}

const GH_API_VALUE = new Set(['-H', '--header', '-q', '--jq', '-t', '--template', '--cache', '-X', '--method']);
const GH_API_FLAG = new Set(['-i', '--include', '--paginate', '--slurp', '--verbose']);
const GH_READS = { pr: new Set(['view', 'diff', 'list']), issue: new Set(['view', 'list']), run: new Set(['view', 'list']) };

function ghShape(args) {
  const [group, verb] = args;
  if (group === 'api') {
    const endpoints = [];
    for (let i = 1; i < args.length; i++) {
      const a = args[i];
      const eq = a.match(/^(--[\w-]+)=(.*)$/);
      const opt = eq ? eq[1] : a;
      if (GH_API_VALUE.has(opt)) {
        const v = eq ? eq[2] : args[++i];
        if ((opt === '-X' || opt === '--method') && !/^GET$/i.test(v || '')) throw new Refuse(`gh api with method ${v || '(none)'}, not a GET`);
      } else if (GH_API_FLAG.has(opt)) {
        continue;
      } else if (isFlag(a)) {
        throw new Refuse(`gh api ${a} is not on the allowlist (a field, input or host sends or redirects a request)`);
      } else {
        endpoints.push(a);
      }
    }
    if (endpoints.length !== 1) throw new Refuse('gh api names exactly one endpoint');
    if (/^graphql$/i.test(endpoints[0]) || /:\/\//.test(endpoints[0])) throw new Refuse(`gh api ${endpoints[0]}: never graphql or a URL`);
    return;
  }
  if (!GH_READS[group] || !GH_READS[group].has(verb)) throw new Refuse(`gh ${args.slice(0, 2).join(' ')} is not a read on the allowlist (gh api GET, pr view|diff|list, issue view|list, run view|list)`);
  const web = args.find((a) => a === '-w' || a === '--web');
  if (web) throw new Refuse(`gh ${group} ${verb} ${web} opens a browser`);
}

const FIND_REFUSED = new Set(['-exec', '-execdir', '-ok', '-okdir', '-delete', '-fprint', '-fprint0', '-fprintf', '-fls']);

const SHAPES = {
  cd(args, ctx) {
    if (args.length !== 1 || isFlag(args[0])) throw new Refuse('cd takes one folder');
    ctx.dir = resolvePath(args[0], ctx.dir, ctx.root);
  },
  pwd(args) {
    if (args.some((a) => !['-P', '-L'].includes(a))) throw new Refuse('pwd takes -P or -L only');
  },
  ls() {},
  cat() {},
  head() {},
  wc() {},
  grep() {},
  tail(args) {
    const f = args.find((a) => /^--(?:follow|retry)/.test(a) || /^-[A-Za-z0-9]*[fF]/.test(a));
    if (f) throw new Refuse(`tail ${f} never ends`);
  },
  rg(args) {
    const bad = args.find((a) => /^--(?:pre|pre-glob|hostname-bin)(?:=|$)/.test(a));
    if (bad) throw new Refuse(`rg ${bad} runs a program`);
  },
  sed(args) {
    if (args[0] !== '-n' || !/^\d+(?:,(?:\d+|\$))?p$/.test(args[1] || '') || args.slice(2).some(isFlag)) {
      throw new Refuse("sed runs only as sed -n '<a>[,<b>]p' [files]");
    }
  },
  find(args) {
    const bad = args.find((a) => FIND_REFUSED.has(a));
    if (bad) throw new Refuse(`find ${bad} runs a program or writes a file`);
  },
  jq(args) {
    if (args.some((a) => a === '-f' || a === '--from-file')) throw new Refuse('jq -f reads a filter the rail cannot see');
    if (args.some((a) => /\$ENV|\benv\b/.test(a))) throw new Refuse('jq env prints the environment');
  },
  git: gitShape,
  curl: curlShape,
  node(args, ctx) {
    if (args.length === 0 || isFlag(args[0])) throw new Refuse(`node ${args[0] || 'with no file'}: node runs only a guarded script file (-e, --eval, -p, --test and every other flag are refused)`);
    const why = checkRun(args[0], args.slice(1), ctx.dir, ctx.root);
    if (why) throw new Refuse(`${why}. A white-hat script runs only from $VIVREAL_REPOS/_ops/<release>/security/ or _ops/<release>/walk/, as JS or TS that imports openGuardedRequest from ./harness.mts, with every code file in its folder free of other network, process or computed-import use`);
  },
  aws: awsShape,
  gh: ghShape,
  date(args) {
    if (args.some((a) => /^(?:-s|--set)/.test(a))) throw new Refuse('date --set');
  },
  echo() {},
  printf() {},
};

// ---------------------------------------------------------------- the B-1 script check

/** A path word as the file system reads it, or null when it holds a form the rail cannot resolve. */
function resolvePath(word, dir, root) {
  let p = String(word);
  if (!p || /[$~*?%{}[\]]/.test(p)) return null;
  if (WIN) {
    const msys = p.match(/^\/([a-zA-Z])(\/.*)?$/);
    if (msys) p = `${msys[1]}:${msys[2] || '/'}`;
  }
  if (path.isAbsolute(p)) return path.resolve(p);
  return dir ? path.resolve(dir, p) : null;
}

const realOr = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
};
const endsWithPath = (p, tail) => (WIN ? slash(p).toLowerCase().endsWith(tail.toLowerCase()) : slash(p).endsWith(tail));
function under(p, dir) {
  const rel = path.relative(dir, p);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** `security` or `walk` when the real path sits under `<root>/_ops/<release>/<that>/`, else null. */
function opsArea(real, root) {
  const ops = root && realOr(path.join(root, '_ops'));
  if (!ops || !under(real, ops)) return null;
  const parts = path.relative(ops, real).split(path.sep);
  const area = (parts[1] || '').toLowerCase();
  return parts.length >= 3 && (area === 'security' || area === 'walk') ? area : null;
}

/** Where a Write, Edit or NotebookEdit lands, realpathed through its nearest existing folder. */
function writeArea(file, root) {
  const abs = resolvePath(file, null, root);
  if (!abs) return null;
  let cur = abs;
  const tail = [];
  while (!fs.existsSync(cur)) {
    tail.unshift(path.basename(cur));
    const up = path.dirname(cur);
    if (up === cur) return null;
    cur = up;
  }
  const real = realOr(cur);
  return real ? opsArea(path.join(real, ...tail), root) : null;
}

// run.js's own CODE_FILE (hq packages/fleet-ops/mute-audit/lib.js): the files its audits read.
const CODE_FILE = /\.(?:js|mjs|cjs|ts|mts|tsx)$/i;
const RUNNER = '/packages/fleet-ops/e2e-local/walk/run.js';
const HARNESS_LIB = '/packages/fleet-ops/e2e-local/walk/lib.mts';
const SAFE_BUILTINS = new Set([
  'fs', 'fs/promises', 'path', 'path/posix', 'path/win32', 'url', 'util', 'util/types', 'crypto', 'assert',
  'assert/strict', 'os', 'events', 'stream', 'stream/promises', 'buffer', 'string_decoder', 'readline',
  'readline/promises', 'timers', 'timers/promises', 'zlib', 'querystring', 'perf_hooks', 'process', 'console',
]);
const OGR_IMPORT = /\bimport\s*\{[^}]*\bopenGuardedRequest\b[^}]*\}\s*from\s*['"]\.\/harness\.mts['"]/;
// Whitespace around `import` and `from` is optional (pass 3 B-18: `import{connect}from'node:net'`).
const SPEC_STATIC = /\b(?:import|export)\b\s*(?:type\s+)?(?:[\w*${}\s,]+?\s*\bfrom\s*)?['"]([^'"\n]+)['"]/g;
const SPEC_CALL = /\b(?:require|import)\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
const RAW_USE = [
  [/\b(?:require|import)\s*(?:\(\s*(?!['"][^'"\n]+['"]\s*\))|`)/, 'a module loaded by a computed name'],
  [/(?<![.\w$])fetch(?![\w$])/, 'fetch'],
  [/\b(?:XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/, 'a browser network API'],
  [/\b(?:globalThis|global|self|window)\s*(?:\.|\[)/, 'a global object reached by name'],
  [/\.\s*(?:binding|_linkedBinding|dlopen)\s*\(|\bgetBuiltinModule\b|\bmainModule\b|\bmodule\s*\.\s*(?:constructor|require)\b|\bcreateRequire\b/, 'a module loader reached around import'],
  [/(?<![.\w$])eval\s*\(|\bnew\s+Function\b|(?<![.\w$])Function\s*\(|\.\s*constructor\s*\(/, 'code evaluated from text'],
  [/\b(?:Deno|Bun)\s*\./, 'a runtime API outside the guard'],
  [/\\u\{?[0-9a-fA-F]|\\x[0-9a-fA-F]{2}/, 'a unicode or hex escape, which can spell a name the audit reads'],
  [/external-targets/i, 'the external-targets file, which only the main thread writes'],
];
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_FOLDER_FILES = 400;

function readCapped(file) {
  if (fs.statSync(file).size > MAX_FILE_BYTES) throw new Error('over 1 MB');
  return fs.readFileSync(file, 'utf8');
}

/** Whether an import specifier is one a white-hat script may load. */
function allowedSpec(spec, root) {
  if (SAFE_BUILTINS.has(spec.replace(/^node:/, ''))) return true;
  if (/^\.\/[^/\\]+$/.test(spec) && CODE_FILE.test(spec)) return true;
  let p = spec;
  if (/^file:/i.test(p)) {
    try {
      p = fileURLToPath(p);
    } catch {
      return false;
    }
  }
  if (!path.isAbsolute(p) && !/^[A-Za-z]:[/\\]/.test(p)) return false;
  const real = realOr(p);
  const top = root && realOr(root);
  return Boolean(real && top && under(real, top) && endsWithPath(real, HARNESS_LIB));
}

/** Why a code file in the script's folder steps outside the guard, or '' (every CODE_FILE, not recursive). */
function auditFolder(dir, root) {
  let names;
  try {
    names = fs.readdirSync(dir).filter((n) => CODE_FILE.test(n)).sort();
  } catch (e) {
    return `the script's folder ${dir} could not be read (${e.message})`;
  }
  if (names.length > MAX_FOLDER_FILES) return `the script's folder ${dir} holds more than ${MAX_FOLDER_FILES} code files`;
  for (const name of names) {
    const full = path.join(dir, name);
    let text;
    try {
      if (!fs.statSync(full).isFile()) continue;
      text = readCapped(full);
    } catch (e) {
      return `${full} could not be read (${e.message})`;
    }
    for (const rx of [SPEC_STATIC, SPEC_CALL]) {
      for (const m of text.matchAll(rx)) {
        if (!allowedSpec(m[1], root)) return `${full} imports ${m[1]}; a white-hat script may import only node built-ins with no network or process access, a sibling ./<file> and the walk harness`;
      }
    }
    for (const [rx, what] of RAW_USE) {
      const m = text.match(rx);
      if (m) return `${full} uses ${what} (${m[0].trim()}), outside the guarded request context`;
    }
  }
  return '';
}

/** Why a script file may not run, or '' when it sits in the allowed folders and keeps to the guard. */
function checkScript(word, dir, root) {
  const abs = resolvePath(word, dir, root);
  if (!abs) return `a script path the rail cannot resolve (${word})`;
  const real = realOr(abs);
  if (!real) return `a script the rail cannot read (${abs})`;
  if (!opsArea(real, root)) return `a script outside $VIVREAL_REPOS/_ops/<release>/security/ and _ops/<release>/walk/ (${real})`;
  if (!CODE_FILE.test(real)) return `${real} is not a JS or TS file, so it cannot import openGuardedRequest`;
  let text;
  try {
    text = readCapped(real);
  } catch (e) {
    return `a script the rail cannot read (${real}: ${e.message})`;
  }
  if (!OGR_IMPORT.test(text)) return `${real} does not import openGuardedRequest from ./harness.mts, so its requests would skip the guard`;
  return auditFolder(path.dirname(real), root);
}

/** Why running `file` (and, for hq's walk/run.js, its row script) is refused, or ''. */
function checkRun(file, rest, dir, root) {
  const abs = resolvePath(file, dir, root);
  const real = abs && realOr(abs);
  const top = root && realOr(root);
  if (real && top && under(real, top) && endsWithPath(real, RUNNER)) {
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--config') {
        i++;
        continue;
      }
      if (rest[i].startsWith('--config=')) continue;
      return checkScript(rest[i], dir, root);
    }
    return 'walk/run.js with no row script';
  }
  return checkScript(file, dir, root);
}

// ---------------------------------------------------------------- the external-targets file (B-9)

// Mirrors hq packages/fleet-ops/e2e-local/walk/request-guard.js loadExternalTargets; both suites pin
// white-hat-targets-cases.json, so a drift goes red on one side.
const OWNERS = new Set(['Justin', 'Hunter']);
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const TARGET_LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
// `<exact words> from <Justin|Hunter>, <ISO UTC>`: the owner and the time are read from the GO itself.
const GO_FORM = /\sfrom (Justin|Hunter), (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)(?![\d.])/;
const normalHost = (h) => h.toLowerCase().replace(/\.$/, '');
function isIpLiteral(h) {
  const bare = h.replace(/^\[|\]$/g, '');
  if (net.isIP(bare) || bare.includes(':')) return true;
  return /^(?:0x[0-9a-f]*|\d+)$/i.test(normalHost(bare).split('.').pop());
}

/** The hosts one parsed external-targets file approves at `now`, or [] when anything in it is invalid. */
function approvedTargets(doc, now) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return [];
  const go = typeof doc.go === 'string' ? GO_FORM.exec(doc.go) : null;
  if (!go || !OWNERS.has(go[1]) || Number.isNaN(Date.parse(go[2])) || !doc.go.slice(0, go.index).trim()) return [];
  if (Date.parse(go[2]) > now) return [];
  const expires = typeof doc.expiresAt === 'string' && ISO_UTC.test(doc.expiresAt) ? Date.parse(doc.expiresAt) : NaN;
  if (Number.isNaN(expires) || expires <= now) return [];
  if (!Array.isArray(doc.hosts) || doc.hosts.length === 0) return [];
  const out = [];
  for (const h of doc.hosts) {
    if (typeof h !== 'string' || isIpLiteral(h)) return [];
    const n = normalHost(h);
    if (!HOSTNAME.test(n) || TARGET_LOCAL.has(n)) return [];
    out.push(n);
  }
  return out;
}

/** Every host a current, valid external-targets file under `<root>/_ops/<release>/security/` approves. */
function loadApproved(root, now = Date.now()) {
  const hosts = new Set();
  if (!root) return hosts;
  let releases = [];
  try {
    releases = fs.readdirSync(path.join(root, '_ops'), { withFileTypes: true }).filter((d) => d.isDirectory());
  } catch {
    return hosts;
  }
  for (const d of releases) {
    const file = path.join(root, '_ops', d.name, 'security', TARGETS_FILE);
    let doc;
    try {
      doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    for (const h of approvedTargets(doc, now)) hosts.add(h);
  }
  return hosts;
}

// ---------------------------------------------------------------- the decision

/** Why a shell command is refused, or '' when every segment matches an allowed shape. */
function shellRefusal(command, { approved = new Set(), root = null, cwd = null } = {}) {
  if (String(command).toLowerCase().includes('external-targets')) {
    return 'the command names the external-targets file, which only the main thread writes; read it with the Read tool';
  }
  const ctx = { approved, root, dir: cwd || null };
  try {
    for (const { words } of lex(command, root)) {
      const name = nameOf(words[0]);
      const shape = Object.prototype.hasOwnProperty.call(SHAPES, name) ? SHAPES[name] : null;
      if (!shape) throw new Refuse(`${words[0]} is not on the white-hat's allowlist`);
      shape(words.slice(1), ctx);
    }
  } catch (e) {
    if (e instanceof Refuse) return e.message;
    throw e;
  }
  return '';
}

/** The decision for one white-hat tool call: `{ refuse: false }` or `{ refuse: true, reason }`. */
function decide({ toolName, toolInput, approved = new Set(), root = null, cwd = null }) {
  const ti = toolInput || {};
  if (toolName === 'Write' || toolName === 'Edit' || toolName === 'NotebookEdit') {
    const p = slash(ti.file_path || ti.notebook_path || '');
    if (path.posix.basename(p).toLowerCase() === TARGETS_FILE) {
      return { refuse: true, reason: `the external-targets file is the main thread's, written with the owner's GO quoted; the white-hat never writes it (${p}).` };
    }
    if (!writeArea(p, root)) {
      return { refuse: true, reason: `the white-hat writes only under $VIVREAL_REPOS/_ops/<release>/security/ (its findings) and _ops/<release>/walk/ (a probe script that imports openGuardedRequest); not ${p}.` };
    }
    return { refuse: false };
  }
  if (toolName === 'PowerShell') {
    return { refuse: true, reason: 'PowerShell is not on the white-hat\'s allowlist; use Bash with an allowed shape.' };
  }
  if (toolName !== 'Bash') return { refuse: false };
  const why = shellRefusal(String(ti.command || ''), { approved, root, cwd });
  return why ? { refuse: true, reason: `${why}. The rail is an allowlist: every segment of the command must match one allowed shape (white-hat-rail.cjs header).` } : { refuse: false };
}

function main() {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  } catch {
    return; // the agent is unknown, so the rail cannot tell it applies
  }
  if (!AGENT.test(String(data.agent_type || ''))) return;
  let d;
  try {
    const { resolveReposRoot } = require('./repos-root.cjs');
    const cwd = data.cwd || process.cwd();
    const { root } = resolveReposRoot({ env: process.env, starts: [cwd] });
    d = decide({ toolName: data.tool_name, toolInput: data.tool_input, approved: loadApproved(root), root, cwd });
  } catch (e) {
    d = { refuse: true, reason: `the rail itself failed (${e && e.message}), so it refuses rather than guess.` };
  }
  if (!d.refuse) return;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `Refused by the vivreal-workflow white-hat rail (design section 5): ${d.reason}`,
      },
    }),
  );
}

if (require.main === module) {
  main();
  process.exit(0);
}

module.exports = { decide, shellRefusal, lex, urlTarget, writeArea, approvedTargets, loadApproved, AGENT };
