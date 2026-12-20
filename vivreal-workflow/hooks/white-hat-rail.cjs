'use strict';
// PreToolUse rail for the white-hat agent only (agent_type `vivreal-principal:white-hat`; process
// tune-up design section 5, review-1 B-6, skills review pass 1 B-1 to B-4 and B-9). A plugin
// subagent's own frontmatter `hooks` are ignored by Claude Code, so the rail is this
// vivreal-workflow hook keyed on the agent type, which the hook input carries inside a subagent
// (`agent_type`, pinned by fixtures/pretooluse-recorded.json). Every other caller, the main thread
// included, passes untouched.
//
// It guards against ACCIDENTAL calls. It matches text, so a deliberate rephrase can pass it; the
// agent's charter ("I never rephrase a command to get around it") is the control for that. Where
// it cannot read a form, it refuses rather than allows (fail closed). For the white-hat it REFUSES:
//   1. A network call (curl, wget, Invoke-WebRequest, iwr, Invoke-RestMethod, irm, nc, ncat,
//      netcat, telnet, socat, dig, nslookup, openssl s_client, PowerShell's .NET web types, or a
//      node, python, deno, bun, ruby, perl or php one-liner naming a network module) to any host
//      that is not `localhost` or `127.0.0.1`, unless a CURRENT owner-approved external-targets
//      file (below) lists it. A call whose host it cannot see (`curl $URL`) is refused, and so is
//      one that could carry a hidden or rerouted target beside a visible one: `$(`, backticks,
//      `$VAR` or `${`, `%VAR%`, `xargs`, a `*_proxy=` variable, curl `-K`/`--config`,
//      `--connect-to`, `--resolve`, `--next`, `--variable`, `--expand-*`, wget `-i`/`--input-file`,
//      `-e`/`--execute`, `--config` (B-2). A curl proxy (`-x`, `--proxy`, `--socks*`) is read as a
//      host the request goes to.
//   2. A shell request to `localhost`, `127.0.0.1` or an approved host that is not a GET, HEAD or
//      OPTIONS (main-thread rulings for runs 5 and 6): a curl method or body without `-G`, wget
//      `--method`, `--post-*`, `--body-*`, PowerShell `-Method`, `-Body`, `-InFile`, a .NET
//      `Upload*`, `Post*`, `Put*`, `Patch*`, `Delete*` or `Send*` call, an inline request with another
//      method, a write call or a body, and a raw socket tool (nc, ncat, netcat, telnet, socat,
//      s_client, .NET sockets, Start-BitsTransfer). Writes go through the guarded request context
//      (`openGuardedRequest`, hq `packages/fleet-ops/e2e-local/walk/request-guard.js`).
//   3. Every `aws` call that is not a read (B-4): the operation's first word must be get, list,
//      describe, head, wait, lookup, search, filter, scan or query, or the operation batch-get-*;
//      in s3 only `ls` and a `cp` from s3:// to a local path. `aws` quoted, path-qualified or
//      `aws.exe` is still aws; an aws command holding an expansion, or one whose service and
//      operation it cannot read, is refused. `sam`, `cdk`, `sls` or `serverless` deploy, delete,
//      destroy or remove too.
//   4. Tools that reach production with no host to check (B-3): `gh` other than `gh api` as a GET
//      with no `-f`/`-F`/`--field`/`--raw-field`/`--input` (and never graphql) or a view, list,
//      status, diff or checks read; mongosh, mongo and the mongo tools, ssh, scp, sftp, rsync;
//      `git push`. And text it cannot read run as code: `iex`/`Invoke-Expression`, `eval`,
//      PowerShell `-EncodedCommand` (`-e`, `-ec`, `-enc...`), Start-Process, an interpreter reading
//      its program from a pipe, stdin or a redirect (`| bash`, `| sh`, `bash -s`, `node -`).
//   5. Running a script file (B-1): an interpreter (node, nodejs, tsx, ts-node, deno, bun, python,
//      py, ruby, perl, php, bash, sh, zsh, pwsh, powershell, `source`, `.`), `npx tsx`, a path run
//      directly, or a row script run by hq's `walk/run.js`. The script must sit under
//      `$VIVREAL_REPOS/_ops/<release>/security/` or `_ops/<release>/walk/`, be JS or TS, import
//      `openGuardedRequest` from `./harness.mts`, and every code file in its folder (as run.js's own
//      audits read it) may import only node built-ins with no network or process access, a sibling
//      `./<file>`, or the walk harness's `lib.mts`, and use no `fetch`, XMLHttpRequest, WebSocket,
//      EventSource, `globalThis`, `eval`, `Function`, or a computed `require`/`import`. Any other
//      package runner (npx, npm, pnpm, yarn, bunx, pipx, uvx), a preloaded module (`node -r`,
//      `--import`, `python -m`), or a file it cannot read is refused. Inline code that spawns a
//      process, evaluates text or loads a local file is refused too.
//   6. A Write, Edit or NotebookEdit outside `_ops/<release>/security/` and `_ops/<release>/walk/`
//      (B-1), and any write to an external-targets file by any tool, or a shell command naming one:
//      the main thread writes it, with the owner's GO quoted.
//
// The scan reads the whole command text, wrappers and quoted inner shells included (`timeout 60
// curl`, `bash -lc 'aws lambda invoke ...'`), so it over-refuses rather than misses: a `grep curl`
// is read as a curl call. The agent searches with the Grep tool and reads with Read instead.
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
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const TARGETS_FILE = 'external-targets.json';
// The read verbs an aws operation may start with (B-4); everything else is refused.
const AWS_READ_VERBS = new Set(['get', 'list', 'describe', 'head', 'wait', 'lookup', 'search', 'filter', 'scan', 'query']);
const AWS_VALUE_OPTS = new Set([
  '--region', '--profile', '--output', '--endpoint-url', '--query', '--cli-read-timeout', '--cli-connect-timeout',
  '--color', '--ca-bundle', '--cli-binary-format',
]);
// A token shaped like a file name is not read as a bare host (`-o out.json`).
const FILE_EXT = new Set([
  'json', 'js', 'cjs', 'mjs', 'ts', 'tsx', 'jsx', 'txt', 'md', 'log', 'html', 'htm', 'csv', 'yml', 'yaml', 'sh',
  'ps1', 'py', 'xml', 'pem', 'crt', 'key', 'har', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'out', 'tmp', 'env',
  'lock', 'map', 'gz', 'zip', 'tar', 'tgz', 'bin', 'cfg', 'conf', 'ini', 'toml', 'pdf', 'css', 'mp4', 'mov', 'exe',
  'cmd', 'bat', 'dll', 'mts',
]);

const NET_TOOL = /(?<![\w.-])(curl|wget|invoke-webrequest|iwr|invoke-restmethod|irm|nc|ncat|netcat|telnet|socat|dig|nslookup|s_client)(?:\.exe)?(?![\w.-])/gi;
const INLINE_CODE = /(?<![\w.-])(?:node|nodejs|python3?|py|deno|bun|ruby|perl|php)(?:\.exe)?\s+(?:[^\s;&|]+\s+)*?(?:-e|--eval|-p|--print|-c|-r|eval)(?![\w-])/i;
const NET_MODULE = /\b(?:https?|net|tls|dgram|dns|http2|undici|axios|node-fetch|fetch|requests|urllib\d?|socket|httpx|aiohttp|websocket|ws)\b/i;
// PowerShell's .NET web types (B-3): a network call, read for hosts and writes like curl.
const PS_NET = /\b(?:Net\.)?(?:WebClient|HttpWebRequest|HttpClient)\b|\bNet\.WebRequest\b/i;
const PS_NET_WRITE = /\.(?:Upload|Post|Put|Patch|Delete|Send)\w*\s*\(/i;
// .NET sockets and BITS transfers: bytes the rail cannot read.
const PS_RAW = /\b(?:Net\.Sockets|TcpClient|UdpClient|Start-BitsTransfer)\b/i;
const URL_HOST = /\b[a-z][a-z0-9+.-]*:\/\/(?:[^\s/'"`@]*@)?(\[[^\]\s]*\]|[^\s/'"`?#:)]+)/gi;
const KEYED_HOST = /\b(?:host|hostname)\s*[:=]\s*['"`]([^'"`\s]+)['"`]/gi;
const CONNECT_HOST = /-connect\s+['"]?([^\s'":]+)/gi;
const BARE_HOST = /^(?:\d{1,3}(?:\.\d{1,3}){3}|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24})(?::\d{1,5})?(?:\/\S*)?$/i;
const IAC_CALL = /(?<![\w.-])(sam|cdk|sls|serverless)(?:\.cmd|\.exe)?\s+(deploy|delete|destroy|remove)(?![\w-])/gi;

// The methods openGuardedRequest allows without a fixture.
const READ_METHOD = /^(?:GET|HEAD|OPTIONS)$/i;
const RAW_SOCKET_TOOLS = new Set(['nc', 'ncat', 'netcat', 'telnet', 'socat', 's_client', 'dotnet-socket']);
const HTTP_TOOL = /(?<![\w.-])(?:curl|wget|invoke-webrequest|iwr|invoke-restmethod|irm)(?:\.exe)?(?![\w.-])/i;
const CURL = /(?<![\w.-])curl(?:\.exe)?(?![\w.-])/i;
const WGET = /(?<![\w.-])wget(?:\.exe)?(?![\w.-])/i;
// curl short options that take an argument: the rest of a cluster (`-oout.json`) is that argument.
const CURL_ARG_FLAGS = new Set('AbcCdDeEFHKmoPQrtTuUwxXyYz'.split(''));
const CURL_BODY_LONG = /^--(?:data(?:-raw|-binary|-urlencode|-ascii)?|json|form(?:-string)?|upload-file)(?:=|$)/i;
const WGET_BODY_LONG = /^--(?:post-data|post-file|body-data|body-file)(?:=|$)/i;
const PS_METHOD = /^-me(?:t(?:h(?:o(?:d)?)?)?)?(?::(.*))?$/i;
// `-bo` at least: curl's `-b` is its cookie option, not a body.
const PS_BODY = /^-(?:bo(?:dy?)?|inf(?:i(?:l(?:e)?)?)?)(?::.*)?$/i;
const INLINE_METHOD = /\bmethod\s*[:=]\s*['"`]?([^\s'"`,)}]+)/gi;
const INLINE_WRITE_CALL = /\.(?:post|put|patch|delete)\s*\(|\.request\s*\(\s*['"`](?!get\b|head\b|options\b)/i;
const NODE_BODY = /\bbody\s*:/i;
const PY_BODY = /\b(?:data|json|files)\s*=(?![=>])/i;
const PY_INLINE = /(?<![\w.-])(?:python3?|py)(?:\.exe)?\s/i;

// B-2: forms that can carry a target the rail cannot see, in a command holding a network call.
const HIDDEN_IN_NET = [
  [/\$\(|`|<\(/, 'a command substitution'],
  [/\$\{?[A-Za-z_]/, 'a variable'],
  [/%[A-Za-z_]\w*%/, 'a cmd variable'],
  [/(?<![\w.-])xargs(?![\w.-])/i, 'xargs'],
  [/(?:^|[\s;&|'"])(?:https?|all|ftp)_proxy\s*=/i, 'a proxy variable'],
];
const CURL_HIDDEN = /^(?:-[a-zA-Z]*K|-:|--(?:config|connect-to|resolve|next|variable|expand-[\w-]+)(?:=|$))/;
const WGET_HIDDEN = /^(?:-[a-zA-Z]*[ie]|--(?:input-file|execute|config)(?:=|$))/;
const CURL_PROXY = /^--(?:proxy|preproxy|socks4a?|socks5(?:-hostname)?)(?:=(.*))?$/i;

// B-3 and B-4: whole-command refusals.
const REMOTE_TOOLS = new Set(['mongosh', 'mongo', 'mongodump', 'mongorestore', 'mongoimport', 'mongoexport', 'mongofiles', 'ssh', 'scp', 'sftp', 'rsync']);
const GH_READS = new Set(['view', 'list', 'status', 'diff', 'checks']);
const PS_ENCODED = /^[-/]e(?:c|n\w*)?$/i;

// B-1: script runs.
const INTERPRETERS = new Map([
  ['node', 'js'], ['nodejs', 'js'], ['tsx', 'js'], ['ts-node', 'js'], ['deno', 'js'], ['bun', 'js'],
  ['python', 'py'], ['python3', 'py'], ['py', 'py'], ['ruby', 'rb'], ['perl', 'pl'], ['php', 'php'],
  ['bash', 'sh'], ['sh', 'sh'], ['zsh', 'sh'], ['dash', 'sh'], ['ksh', 'sh'], ['pwsh', 'ps'], ['powershell', 'ps'],
]);
const FAMILY = {
  js: { inline: /^(?:-e|--eval|-p|--print)(?:=|$)/, preload: /^(?:-r|--require|--import|--loader|--experimental-loader)(?:=|$)/ },
  py: { inline: /^-c/, preload: /^-m/ },
  rb: { inline: /^-e/, preload: /^-[rI]/ },
  pl: { inline: /^-[eE]/, preload: /^-[MmI]/ },
  php: { inline: /^-r/, preload: /^-[dc]/ },
};
const PACKAGE_RUNNERS = new Set(['npx', 'npm', 'pnpm', 'yarn', 'bunx', 'pipx', 'uvx']);
const WRAPPERS = new Set(['timeout', 'env', 'sudo', 'nice', 'nohup', 'setsid', 'exec', 'time', 'command', 'builtin']);
const CD_WORDS = new Set(['cd', 'pushd', 'chdir', 'set-location', 'sl']);
// run.js's own CODE_FILE (hq packages/fleet-ops/mute-audit/lib.js): the files its audits read.
const CODE_FILE = /\.(?:js|mjs|cjs|ts|mts|tsx)$/i;
const SCRIPT_FILE = /\.(?:js|mjs|cjs|ts|mts|cts|tsx|jsx|py|sh|bash|zsh|ps1|psm1|rb|pl|php|bat|cmd)$/i;
const RUNNER = '/packages/fleet-ops/e2e-local/walk/run.js';
const HARNESS_LIB = '/packages/fleet-ops/e2e-local/walk/lib.mts';
const SAFE_BUILTINS = new Set([
  'fs', 'fs/promises', 'path', 'path/posix', 'path/win32', 'url', 'util', 'util/types', 'crypto', 'assert',
  'assert/strict', 'os', 'events', 'stream', 'stream/promises', 'buffer', 'string_decoder', 'readline',
  'readline/promises', 'timers', 'timers/promises', 'zlib', 'querystring', 'perf_hooks', 'process', 'console',
]);
const OGR_IMPORT = /\bimport\s*\{[^}]*\bopenGuardedRequest\b[^}]*\}\s*from\s*['"]\.\/harness\.mts['"]/;
const SPEC_STATIC = /\b(?:import|export)\s+(?:type\s+)?(?:[\w*${}\s,]+?\s+from\s+)?['"]([^'"\n]+)['"]/g;
const SPEC_CALL = /\b(?:require|import)\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
const RAW_USE = [
  [/\b(?:require|import)\s*(?:\(\s*(?!['"][^'"\n]+['"]\s*\))|`)/, 'a module loaded by a computed name'],
  [/(?<![.\w$])fetch(?![\w$])/, 'fetch'],
  [/\b(?:XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/, 'a browser network API'],
  [/\b(?:globalThis|global|self|window)\s*(?:\.|\[)/, 'a global object reached by name'],
  [/\bprocess\s*\.\s*(?:binding|_linkedBinding|dlopen|mainModule)\b|\bmodule\s*\.\s*constructor\b|\bcreateRequire\b/, 'a module loader reached around import'],
  [/(?<![.\w$])eval\s*\(|\bnew\s+Function\b|(?<![.\w$])Function\s*\(/, 'code evaluated from text'],
  [/\b(?:Deno|Bun)\s*\./, 'a runtime API outside the guard'],
];
const INLINE_UNSEEN = /\bchild_process\b|\bworker_threads\b|\bsubprocess\b|\bos\s*\.\s*(?:system|popen|exec\w*|spawn\w*|fork)\b|(?<![.\w$])eval\s*\(|\bnew\s+Function\b|(?<![.\w$])exec\s*\(|\bimportlib\b|\b__import__\b|\brunpy\b|\bimport\s*\(|\brequire\s*(?:\(\s*(?!['"][^'"\s]+['"]\s*\))|`)|\brequire\s*\(\s*['"](?:\.{0,2}[/\\]|[A-Za-z]:)|\bnode:vm\b|\brequire\s*\(\s*['"]vm['"]|\bglobalThis\b|\bprocess\s*\.\s*(?:binding|dlopen)\b/;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_FOLDER_FILES = 400;

const unquote = (s) => String(s).replace(/^['"`]+|['"`]+$/g, '');
const slash = (p) => String(p).replace(/\\/g, '/');
const WIN = process.platform === 'win32';

// ---------------------------------------------------------------- words

/** The command's words: quotes and backticks read as spaces (inner shells are read too), operators kept. */
function shellWords(command) {
  return String(command)
    .replace(/\r?\n/g, ' ; ')
    .replace(/(\|\||&&|[;&|])/g, ' $1 ')
    .split(/[\s'"`]+/)
    .filter(Boolean);
}
const OPERATOR = /^(?:\|\||&&|[;&|])$/;
/** A word's command name: no `$(`/`(` prefix, no path, lowercase, no `.exe`/`.cmd`. */
const nameOf = (w) => String(w).replace(/^[$({]+/, '').replace(/[)}]+$/, '').replace(/^.*[/\\]/, '').toLowerCase().replace(/\.(?:exe|cmd)$/, '');
/** The words after `k` up to the next operator. */
function argsAfter(words, k) {
  const out = [];
  for (let i = k + 1; i < words.length && !OPERATOR.test(words[i]); i++) out.push(words[i]);
  return out;
}
/** Whether word `k` starts a command: after an operator, a wrapper, an assignment or a shell's inline flag. */
function atCommand(words, k) {
  if (k === 0) return true;
  const prev = words[k - 1];
  if (OPERATOR.test(prev) || WRAPPERS.has(nameOf(prev)) || /^[A-Za-z_]\w*=/.test(prev)) return true;
  if (/^[-/](?:[a-z]*c|command)$/i.test(prev)) return true;
  if (prev === '-e' && k >= 2 && nameOf(words[k - 2]) === 'wsl') return true;
  return /^\d+(?:\.\d+)?[smhd]?$/.test(prev) && k >= 2 && nameOf(words[k - 2]) === 'timeout';
}

// ---------------------------------------------------------------- shell requests

/**
 * Why one shell segment that runs curl, wget or a PowerShell web call is a write, or '' when it is
 * a GET, HEAD or OPTIONS. Over-refuses rather than misses, like the rest of the rail.
 */
function segmentWrite(segment) {
  const toks = segment.trim().split(/\s+/).filter(Boolean);
  let body = '';
  let get = false;
  const methods = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const next = () => (i + 1 < toks.length ? toks[++i] : '');
    let m;
    if ((m = t.match(/^--request(?:=(.*))?$/i)) || (m = t.match(/^--method(?:=(.*))?$/i))) {
      methods.push(m[1] !== undefined ? m[1] : next());
    } else if (/^--get$/i.test(t)) {
      get = true;
    } else if (CURL_BODY_LONG.test(t) || WGET_BODY_LONG.test(t)) {
      body = body || t.split('=')[0];
    } else if ((m = t.match(PS_METHOD))) {
      methods.push(m[1] !== undefined ? m[1] : next());
    } else if (PS_BODY.test(t)) {
      body = body || t.split(':')[0];
    } else if (/^-[a-zA-Z]/.test(t)) {
      // A curl short-option cluster (`-sX POST`, `-sXPOST`, `-sd @x`, `-sG`).
      for (let c = 1; c < t.length; c++) {
        const ch = t[c];
        if (ch === 'G') get = true;
        if (!CURL_ARG_FLAGS.has(ch)) continue;
        const rest = t.slice(c + 1);
        if (ch === 'X') methods.push(rest || next());
        else if (ch === 'd' || ch === 'F' || ch === 'T') body = body || `-${ch}`;
        else if (!rest) next();
        break;
      }
    }
  }
  const bad = methods.map(unquote).find((x) => !READ_METHOD.test(x));
  if (bad !== undefined) return `method ${bad || '(unseen)'}`;
  if (body && !(get && methods.length === 0)) return `a body (${body})`;
  return '';
}

/** Why a command's request is not a GET, HEAD or OPTIONS, or '' when it is one. */
function shellWrite(command, calls) {
  const raw = calls.filter((c) => RAW_SOCKET_TOOLS.has(c));
  if (raw.length) return `a raw socket tool (${raw.join(', ')}) whose request the rail cannot read`;
  if (calls.includes('dotnet-web') && PS_NET_WRITE.test(command)) return 'a .NET upload or send call';
  for (const segment of command.split(/\|\||&&|[|;\n]/)) {
    if (!HTTP_TOOL.test(segment)) continue;
    const why = segmentWrite(segment);
    if (why) return why;
  }
  if (calls.includes('inline-code')) {
    for (const m of command.matchAll(INLINE_METHOD)) {
      if (!READ_METHOD.test(unquote(m[1]))) return `inline code with method ${m[1]}`;
    }
    if (INLINE_WRITE_CALL.test(command)) return 'inline code calling a write method';
    if (NODE_BODY.test(command) || (PY_INLINE.test(command) && PY_BODY.test(command))) return 'inline code sending a body';
  }
  return '';
}

/** B-2: why a network command could carry a target the rail cannot see, or ''. */
function hiddenTarget(command) {
  for (const [rx, what] of HIDDEN_IN_NET) if (rx.test(command)) return what;
  for (const segment of command.split(/\|\||&&|[|;\n]/)) {
    const toks = segment.trim().split(/\s+/).map(unquote);
    if (CURL.test(segment)) {
      const t = toks.find((x) => CURL_HIDDEN.test(x));
      if (t) return `curl ${t}`;
    }
    if (WGET.test(segment)) {
      const t = toks.find((x) => WGET_HIDDEN.test(x));
      if (t) return `wget ${t}`;
    }
  }
  return '';
}

/** A host as the rail compares a request's: brackets and a port removed, lowercase, one trailing dot removed. */
function normHost(h) {
  let s = String(h).toLowerCase();
  const bracketed = s.match(/^\[([^\]]*)\](?::\d+)?$/);
  if (bracketed) s = bracketed[1];
  else if ((s.match(/:/g) || []).length === 1) s = s.replace(/:\d+$/, '');
  return s.replace(/\.$/, '');
}

/** The network tools a command names (lowercase); inline code, .NET web and .NET socket use by kind. */
function networkCalls(command) {
  const found = [];
  for (const m of command.matchAll(NET_TOOL)) found.push(m[1].toLowerCase());
  if (INLINE_CODE.test(command) && NET_MODULE.test(command)) found.push('inline-code');
  if (PS_NET.test(command)) found.push('dotnet-web');
  if (PS_RAW.test(command)) found.push('dotnet-socket');
  return found;
}

/** The host a curl proxy value names: no scheme, user, path or port. */
const proxyHost = (v) => normHost(unquote(v).replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^[^@/]*@/, '').replace(/\/.*$/, ''));

/**
 * Every host the command names: URL hosts, `host:`/`hostname:` keys, `-connect`, a curl proxy, and,
 * when `bare` (a CLI tool such as curl is in the command), bare host-shaped words. Inline code and
 * .NET calls skip the bare scan, where every `a.b` property access would read as a host. An `Origin:`
 * or `Referer:` header value is a header, not a host the request goes to, so it is left out.
 */
function hostsIn(command, { bare = true } = {}) {
  const hosts = new Set();
  const text = command.replace(/\b(?:origin|referer)\s*:\s*[^\s'"`]+/gi, ' ');
  for (const m of text.matchAll(URL_HOST)) hosts.add(normHost(m[1]));
  for (const m of text.matchAll(KEYED_HOST)) hosts.add(normHost(m[1]));
  for (const m of text.matchAll(CONNECT_HOST)) hosts.add(normHost(m[1]));
  for (const segment of text.split(/\|\||&&|[|;\n]/)) {
    if (!CURL.test(segment)) continue;
    const toks = segment.trim().split(/\s+/);
    for (let i = 0; i < toks.length; i++) {
      const t = unquote(toks[i]);
      const long = t.match(CURL_PROXY);
      const short = t.match(/^-[a-zA-Z]*x(.*)$/);
      if (long) hosts.add(proxyHost(long[1] !== undefined ? long[1] : toks[++i] || ''));
      else if (short) hosts.add(proxyHost(short[1] || toks[++i] || ''));
    }
  }
  if (!bare) {
    hosts.delete('');
    return [...hosts];
  }
  const stripped = text.replace(URL_HOST, ' ');
  for (const raw of stripped.split(/[\s'"`=,;|&()<>]+/)) {
    if (/^localhost(?::\d{1,5})?(?:\/\S*)?$/i.test(raw)) {
      hosts.add('localhost');
      continue;
    }
    if (!raw || raw.startsWith('-') || !BARE_HOST.test(raw)) continue;
    const host = raw.replace(/\/.*$/, '');
    const last = host.replace(/:\d+$/, '').split('.').pop().toLowerCase();
    if (!/^\d+$/.test(last) && FILE_EXT.has(last)) continue;
    hosts.add(normHost(host));
  }
  hosts.delete('');
  return [...hosts];
}

// ---------------------------------------------------------------- aws, gh and the tools with no host

/** Whether `service op ...positional` is an aws read (B-4). */
function awsRead(service, op, positional) {
  if (service === 's3') {
    if (op === 'ls') return true;
    return op === 'cp' && /^s3:\/\//i.test(positional[2] || '') && !/^s3:\/\//i.test(positional[positional.length - 1]);
  }
  if (service === 'configure') return op === 'list';
  if (op.startsWith('batch-get-')) return true;
  return AWS_READ_VERBS.has(op.split('-')[0]);
}

/** The aws (and sam/cdk/serverless) calls a command holds that are not reads, as `service operation` strings. */
function awsWrites(command) {
  const out = [];
  const words = shellWords(command).flatMap((w) => w.split('=')).filter(Boolean);
  const expansion = /\$|`|%[A-Za-z_]\w*%|(?<![\w.-])xargs(?![\w.-])/i.test(command);
  for (let k = 0; k < words.length; k++) {
    if (nameOf(words[k]) !== 'aws') continue;
    const args = argsAfter(words, k);
    if (expansion) {
      out.push('an aws call holding an expansion');
      continue;
    }
    const positional = [];
    const flags = [];
    for (let i = 0; i < args.length; i++) {
      const t = args[i];
      if (t.startsWith('-')) {
        flags.push(t);
        if (positional.length < 2 && AWS_VALUE_OPTS.has(t)) i++;
        continue;
      }
      positional.push(t);
    }
    if (positional.length === 0 && flags.every((f) => f === '--version')) continue;
    if (positional.length === 1 && positional[0].toLowerCase() === 'help') continue;
    if (positional.length < 2) {
      out.push(`aws ${args.join(' ')}`.trim());
      continue;
    }
    const [service, op] = positional.map((t) => t.toLowerCase());
    if (!awsRead(service, op, positional)) out.push(`${service} ${op}`);
  }
  for (const m of command.matchAll(IAC_CALL)) out.push(`${m[1].toLowerCase()} ${m[2].toLowerCase()}`);
  return out;
}

/** Why a `gh` call is not a read, or '' (B-3). */
function ghWrite(words) {
  for (let k = 0; k < words.length; k++) {
    if (nameOf(words[k]) !== 'gh') continue;
    const args = argsAfter(words, k);
    const pos = [];
    let method = null;
    let field = '';
    for (let i = 0; i < args.length; i++) {
      const t = args[i];
      let m;
      if (/^(?:-R|--repo)$/.test(t)) {
        i++;
      } else if ((m = t.match(/^(?:-X|--method)(?:=(.*))?$/))) {
        method = m[1] !== undefined ? m[1] : args[++i] || '';
      } else if (/^-X./.test(t)) {
        method = t.slice(2);
      } else if (/^(?:-f|-F|--field|--raw-field|--input)(?:=|$)/.test(t) || /^-[fF]./.test(t)) {
        field = field || t;
      } else if (!t.startsWith('-')) {
        pos.push(t.toLowerCase());
      }
    }
    if (pos.length === 0) continue;
    if (pos[0] === 'api') {
      if (method !== null && unquote(method).toUpperCase() !== 'GET') return `gh api with method ${method || '(unseen)'}`;
      if (field) return `gh api with ${field}, which sends a body`;
      if (pos.includes('graphql')) return 'gh api graphql, which can mutate';
      continue;
    }
    if (pos[0] === 'search' || (pos[0] === 'auth' && pos[1] === 'status') || GH_READS.has(pos[1])) continue;
    return `gh ${pos.slice(0, 2).join(' ')}`;
  }
  return '';
}

/** Why a command runs text, a remote tool or a push the rail cannot judge, or '' (B-3). */
function unreadableRun(words) {
  for (let k = 0; k < words.length; k++) {
    const name = nameOf(words[k]);
    if (name === 'iex' || name === 'invoke-expression') return `${words[k]}, which runs text the rail cannot read`;
    if (name === 'eval' && atCommand(words, k)) return 'eval, which runs text the rail cannot read';
    if (name === 'start-process' || name === 'saps') return `${words[k]}, which starts a program the rail cannot read`;
    if (REMOTE_TOOLS.has(name)) return `${name}, a remote shell, copy or database client that reaches production with no host the rail can check`;
    if (name === 'pwsh' || name === 'powershell') {
      const enc = argsAfter(words, k).find((a) => PS_ENCODED.test(a));
      if (enc) return `${name} ${enc}, an encoded command the rail cannot read`;
    }
    if (name === 'git') {
      const args = argsAfter(words, k);
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '-C' || args[i] === '-c') {
          i++;
          continue;
        }
        if (args[i].startsWith('-')) continue;
        if (args[i].toLowerCase() === 'push') return 'git push, a write to a shared repository';
        break;
      }
    }
  }
  return '';
}

// ---------------------------------------------------------------- script runs (B-1)

/** A path word as the file system reads it, or null when it holds an expansion the rail cannot resolve. */
function resolvePath(word, dir, root) {
  let p = unquote(word).replace(/\$\{?VIVREAL_REPOS\}?(?![\w])/g, root ? slash(root) : '\0');
  if (/[$~*?%\0]/.test(p) || p.startsWith('<')) return null;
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

/** What an interpreter runs: `{ kind: 'file' | 'inline' | 'stdin' | 'none' | 'refuse' }`. */
function programOf(name, args) {
  const family = INTERPRETERS.get(name);
  if (family === 'sh') {
    for (let i = 0; i < args.length; i++) {
      const t = args[i];
      if (/^-[a-z]*c[a-z]*$/i.test(t)) return { kind: 'inline' };
      if (t === '-s' || t === '-' || t.startsWith('<')) return { kind: 'stdin' };
      if (/^[-+]/.test(t)) {
        if (t === '-o' || t === '+o') i++;
        continue;
      }
      return { kind: 'file', file: t, rest: args.slice(i + 1) };
    }
    return { kind: 'none' };
  }
  if (family === 'ps') {
    for (let i = 0; i < args.length; i++) {
      const t = args[i];
      if (/^[-/](?:f|file)$/i.test(t)) return args[i + 1] ? { kind: 'file', file: args[i + 1], rest: args.slice(i + 2) } : { kind: 'none' };
      if (/^[-/]c(?:o(?:m(?:m(?:a(?:n(?:d)?)?)?)?)?)?$/i.test(t)) return { kind: 'inline' };
      if (/^[-/](?:ex|ep|executionpolicy|w|windowstyle|wd|workingdirectory|configurationname|of|outputformat|if|inputformat)$/i.test(t)) {
        i++;
        continue;
      }
      if (/^[-/]/.test(t)) continue;
      if (/\.ps1$/i.test(t)) return { kind: 'file', file: t, rest: args.slice(i + 1) };
      return { kind: 'inline' };
    }
    return { kind: 'none' };
  }
  const rules = FAMILY[family];
  let sub = name === 'deno' || name === 'bun';
  for (let i = 0; i < args.length; i++) {
    const t = args[i];
    if (t === '-' || t.startsWith('<')) return { kind: 'stdin' };
    if (t === '--') return args[i + 1] ? { kind: 'file', file: args[i + 1], rest: args.slice(i + 2) } : { kind: 'none' };
    if (rules.inline.test(t)) return { kind: 'inline' };
    if (rules.preload.test(t)) return { kind: 'refuse', why: `${name} ${t}, a preloaded module the rail cannot read` };
    if (t.startsWith('-')) continue;
    if (sub) {
      sub = false;
      if (t === 'run') continue;
      if (t === 'eval' && name === 'deno') return { kind: 'inline' };
      if (!SCRIPT_FILE.test(t)) return { kind: 'refuse', why: `${name} ${t}, which runs code the rail cannot read` };
    }
    return { kind: 'file', file: t, rest: args.slice(i + 1) };
  }
  return { kind: 'none' };
}

/**
 * Why a command runs a script the rail cannot vouch for, or '' (B-1). Tracks `cd` so a relative
 * script resolves where the shell would run it.
 */
function scriptRuns(words, cwd, root) {
  let dir = cwd || null;
  let inline = false;
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    if (OPERATOR.test(w)) continue;
    const name = nameOf(w);
    const start = atCommand(words, k);
    if (CD_WORDS.has(name) && start) {
      const target = argsAfter(words, k).find((a) => !a.startsWith('-'));
      dir = target ? resolvePath(target, dir, root) : null;
      continue;
    }
    let args = argsAfter(words, k);
    let prog;
    if (PACKAGE_RUNNERS.has(name)) {
      const at = args.findIndex((a) => !a.startsWith('-'));
      const tool = at >= 0 ? nameOf(args[at]) : '';
      if (name !== 'npx' || (tool !== 'tsx' && tool !== 'ts-node')) return `${name}${tool ? ` ${tool}` : ''}, which runs package code the rail cannot read`;
      k += at + 1;
      args = args.slice(at + 1);
      prog = programOf('tsx', args);
    } else if ((name === 'source' || name === '.') && start) {
      prog = args[0] ? { kind: 'file', file: args[0], rest: args.slice(1) } : { kind: 'stdin' };
    } else if (INTERPRETERS.has(name)) {
      prog = programOf(name, args);
    } else if (start && SCRIPT_FILE.test(unquote(w))) {
      prog = { kind: 'file', file: w, rest: args };
    } else {
      continue;
    }
    const piped = k > 0 && words[k - 1] === '|';
    if (prog.kind === 'refuse') return prog.why;
    if (prog.kind === 'stdin') return `${name} reading its program from stdin or a redirect, which the rail cannot read`;
    if (prog.kind === 'none' && piped) return `${name} reading its program from a pipe, which the rail cannot read`;
    if (prog.kind === 'inline' && !['sh', 'ps'].includes(INTERPRETERS.get(name) || 'js')) inline = true;
    if (prog.kind === 'file') {
      const why = checkRun(prog.file, prog.rest, dir, root);
      if (why) return why;
    }
  }
  return inline ? 'inline' : '';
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

const GUARD_HINT = 'send it through the walk harness\'s guarded request context (openGuardedRequest, packages/fleet-ops/e2e-local/walk/request-guard.js), as a fixture the brief names.';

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
  if (toolName !== 'Bash' && toolName !== 'PowerShell') return { refuse: false };
  const command = String(ti.command || '');
  if (command.toLowerCase().includes('external-targets')) {
    return { refuse: true, reason: 'the command names the external-targets file, which only the main thread writes; read it with the Read tool.' };
  }
  const writes = awsWrites(command);
  if (writes.length) {
    return { refuse: true, reason: `a mutating AWS call, or one it cannot read as a read (${writes.join(', ')}); the white-hat runs only get, list, describe, head, wait, lookup, search, filter, scan, query and batch-get operations, s3 ls and s3 cp from s3, spelled out with no expansion and with --query naming the fields.` };
  }
  const words = shellWords(command);
  const unreadable = unreadableRun(words) || ghWrite(words);
  if (unreadable) return { refuse: true, reason: `${unreadable}. The white-hat reads production only through curl, dig and the read-only tools its charter names.` };
  const script = scriptRuns(words, cwd, root);
  if (script && script !== 'inline') {
    return { refuse: true, reason: `${script}. A white-hat script runs only from $VIVREAL_REPOS/_ops/<release>/security/ or _ops/<release>/walk/, as JS or TS that imports openGuardedRequest from ./harness.mts, with every code file in its folder free of other network, process or computed-import use.` };
  }
  if (script === 'inline' && INLINE_UNSEEN.test(command)) {
    return { refuse: true, reason: `inline code that spawns a process, evaluates text or loads a local file the rail cannot read (${command.match(INLINE_UNSEEN)[0]}).` };
  }
  const calls = networkCalls(command);
  if (calls.length === 0) return { refuse: false };
  const hosts = hostsIn(command, { bare: calls.some((c) => !['inline-code', 'dotnet-web', 'dotnet-socket'].includes(c)) });
  if (hosts.length === 0) {
    return { refuse: true, reason: `a network call (${calls.join(', ')}) whose host the rail cannot see; write the full URL with its host, and search code with the Grep tool, not a shell line that names ${calls[0]}.` };
  }
  const outside = hosts.filter((h) => !LOCAL_HOSTS.has(h) && !approved.has(h));
  if (outside.length) {
    return { refuse: true, reason: `a network call (${calls.join(', ')}) to ${outside.join(', ')}, which is not localhost or 127.0.0.1 and not in a current owner-approved external-targets file ($VIVREAL_REPOS/_ops/<release>/security/external-targets.json).` };
  }
  const why = shellWrite(command, calls);
  if (why) {
    const where = hosts.some((h) => !LOCAL_HOSTS.has(h)) ? 'an owner-approved production host' : 'the local stack';
    return { refuse: true, reason: `a shell request to ${where} that is not a GET, HEAD or OPTIONS (${why}). The local stack writes the production database (P-local-stack-real-posts), production checks are read only (EXTERNAL mode, O-1c), and a shell request skips the guard: ${GUARD_HINT}` };
  }
  const hidden = hiddenTarget(command);
  if (hidden) {
    return { refuse: true, reason: `a network call (${calls.join(', ')}) beside ${hidden}, which can carry a host the rail cannot see; spell every URL out in full with no expansion, list file or reroute.` };
  }
  return { refuse: false };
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

module.exports = { decide, networkCalls, hostsIn, awsWrites, shellWrite, hiddenTarget, ghWrite, unreadableRun, scriptRuns, writeArea, approvedTargets, loadApproved, normHost, AGENT };
