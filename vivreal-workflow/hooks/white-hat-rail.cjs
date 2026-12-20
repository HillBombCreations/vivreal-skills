'use strict';
// PreToolUse rail for the white-hat agent only (agent_type `vivreal-principal:white-hat`; process
// tune-up design section 5, review-1 B-6). A plugin subagent's own frontmatter `hooks` are ignored
// by Claude Code, so the rail is this vivreal-workflow hook keyed on the agent type, which the hook
// input carries inside a subagent (`agent_type`, pinned by fixtures/pretooluse-recorded.json).
// Every other caller, the main thread included, passes untouched.
//
// For the white-hat it REFUSES:
//   1. A Bash or PowerShell network call (curl, wget, Invoke-WebRequest, iwr, Invoke-RestMethod,
//      irm, nc, ncat, netcat, telnet, socat, dig, nslookup, openssl s_client, or a node, python,
//      deno, bun, ruby, perl or php one-liner that names a network module) to any host that is
//      not `localhost` or `127.0.0.1`, unless the host is listed in a CURRENT owner-approved
//      external-targets file (below). A network call whose host it cannot see (`curl $URL`) is
//      refused too: the rail fails closed for this agent.
//   2. Every mutating `aws` call: an operation whose first word is a write verb (MUTATING_VERBS),
//      the s3 writes (`rm`, `mb`, `rb`, `mv`, `sync`, and `cp` to an `s3://` destination), and
//      `sam`, `cdk`, `sls` or `serverless` deploy or delete.
//   3. Any write to an external-targets file, by Write, Edit or NotebookEdit, and any Bash or
//      PowerShell command that names one: the main thread writes it, with the owner's GO quoted.
//   4. A shell request to `localhost`, `127.0.0.1` or an approved external host that is not a GET,
//      HEAD or OPTIONS (main-thread rulings for runs 5 and 6, 2026-12-20T17:38:40Z and 17:51:26Z, on
//      review-1 B-6 and O-1c): the local stack writes the production database
//      (P-local-stack-real-posts), production checks are read only, and a shell request skips the
//      guard. Refused: a curl method other than GET, HEAD or OPTIONS (`-X`, `--request`) or a body
//      (`-d`, `--data*`, `--json`, `-F`, `--form*`, `-T`, `--upload-file`) without `-G`; wget
//      `--method`, `--post-*`, `--body-*`; PowerShell `-Method` other than those three, `-Body`,
//      `-InFile`; an inline node or python request with another method, a `.post/.put/.patch/.delete(`
//      call or a body; and a raw socket tool (nc, ncat, netcat, telnet, socat, s_client), whose bytes
//      it cannot read. A method it cannot see (`-X "$M"`) is refused. Writes go through the guarded
//      request context (`openGuardedRequest`, hq `packages/fleet-ops/e2e-local/walk/request-guard.js`),
//      which allows the same three methods.
//
// The scan reads the whole command text, wrappers and quoted inner shells included (`timeout 60
// curl`, `bash -lc 'aws lambda invoke ...'`), so it over-refuses rather than misses: a `grep curl`
// is read as a curl call. The agent searches with the Grep tool and reads with Read instead.
//
// The external-targets file: `$VIVREAL_REPOS/_ops/<release>/security/external-targets.json`, JSON
// `{ hosts: ["host", ...], go: "<the owner's exact words> from <Justin|Hunter>, <ISO UTC time>",
// expiresAt: "<ISO UTC time>" }`, the one shape hq's request-guard.js reads too (main-thread ruling
// for run 6, 2026-12-20T17:51:26Z). A file counts only when all three are present and valid and the
// GO's time <= now < expiresAt; a host is an exact hostname, no scheme, port, path or wildcard. One
// invalid host makes the whole file count for nothing. Other keys are ignored.
//
// Fails open only before it knows the agent (an unreadable payload); once the caller is the
// white-hat, its own error refuses the call.
const fs = require('fs');
const path = require('path');

const AGENT = /^(?:vivreal-principal:)?white-hat$/;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const TARGETS_FILE = 'external-targets.json';
const MUTATING_VERBS = new Set([
  // The design's list (section 5, Rail).
  'create', 'put', 'delete', 'update', 'attach', 'detach', 'invoke', 'start', 'stop', 'run', 'send', 'publish', 'tag',
  // The rest of AWS's write prefixes: "every mutating aws verb".
  'untag', 'deploy', 'execute', 'modify', 'set', 'remove', 'add', 'enable', 'disable', 'register', 'deregister',
  'reset', 'rotate', 'cancel', 'associate', 'disassociate', 'import', 'copy', 'restore', 'revoke', 'authorize',
  'upload', 'terminate', 'reboot', 'replace', 'purge', 'apply', 'accept', 'reject', 'complete', 'abort', 'retry',
  'resume', 'suspend', 'test', 'increase', 'decrease', 'change', 'confirm', 'merge', 'promote',
]);
const S3_WRITES = new Set(['rm', 'mb', 'rb', 'mv', 'sync']);
const AWS_VALUE_OPTS = new Set([
  '--region', '--profile', '--output', '--endpoint-url', '--query', '--cli-read-timeout', '--cli-connect-timeout',
  '--color', '--ca-bundle', '--cli-binary-format',
]);
// A token shaped like a file name is not read as a bare host (`-o out.json`).
const FILE_EXT = new Set([
  'json', 'js', 'cjs', 'mjs', 'ts', 'tsx', 'jsx', 'txt', 'md', 'log', 'html', 'htm', 'csv', 'yml', 'yaml', 'sh',
  'ps1', 'py', 'xml', 'pem', 'crt', 'key', 'har', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'out', 'tmp', 'env',
  'lock', 'map', 'gz', 'zip', 'tar', 'tgz', 'bin', 'cfg', 'conf', 'ini', 'toml', 'pdf', 'css', 'mp4', 'mov', 'exe',
  'cmd', 'bat', 'dll',
]);

const NET_TOOL = /(?<![\w.-])(curl|wget|invoke-webrequest|iwr|invoke-restmethod|irm|nc|ncat|netcat|telnet|socat|dig|nslookup|s_client)(?:\.exe)?(?![\w.-])/gi;
const INLINE_CODE = /(?<![\w.-])(?:node|nodejs|python3?|py|deno|bun|ruby|perl|php)(?:\.exe)?\s+(?:[^\s;&|]+\s+)*?(?:-e|--eval|-p|--print|-c|-r|eval)(?![\w-])/i;
const NET_MODULE = /\b(?:https?|net|tls|dgram|dns|http2|undici|axios|node-fetch|fetch|requests|urllib\d?|socket|httpx|aiohttp|websocket|ws)\b/i;
const URL_HOST = /\b[a-z][a-z0-9+.-]*:\/\/(?:[^\s/'"`@]*@)?(\[[^\]\s]*\]|[^\s/'"`?#:)]+)/gi;
const KEYED_HOST = /\b(?:host|hostname)\s*[:=]\s*['"`]([^'"`\s]+)['"`]/gi;
const CONNECT_HOST = /-connect\s+['"]?([^\s'":]+)/gi;
const BARE_HOST = /^(?:\d{1,3}(?:\.\d{1,3}){3}|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24})(?::\d{1,5})?(?:\/\S*)?$/i;
const AWS_CALL = /(?<![\w.-])aws(?:\.exe)?\s+([^;&|\n'"`)]*)/gi;
const IAC_CALL = /(?<![\w.-])(sam|cdk|sls|serverless)(?:\.cmd|\.exe)?\s+(deploy|delete|destroy|remove)(?![\w-])/gi;

// The methods openGuardedRequest allows without a fixture.
const READ_METHOD = /^(?:GET|HEAD|OPTIONS)$/i;
const RAW_SOCKET_TOOLS = new Set(['nc', 'ncat', 'netcat', 'telnet', 'socat', 's_client']);
const HTTP_TOOL = /(?<![\w.-])(?:curl|wget|invoke-webrequest|iwr|invoke-restmethod|irm)(?:\.exe)?(?![\w.-])/i;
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

const unquote = (s) => String(s).replace(/^['"`]+|['"`]+$/g, '');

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

const normHost = (h) => String(h).toLowerCase().replace(/^\[|\]$/g, '').replace(/:\d+$/, '').replace(/\.$/, '');

/** The network tools a command names (lowercase), inline network code reported as `inline-code`. */
function networkCalls(command) {
  const found = [];
  for (const m of command.matchAll(NET_TOOL)) found.push(m[1].toLowerCase());
  if (INLINE_CODE.test(command) && NET_MODULE.test(command)) found.push('inline-code');
  return found;
}

/**
 * Every host the command names: URL hosts, `host:`/`hostname:` keys, `-connect`, and, when `bare`
 * (a CLI tool such as curl is in the command), bare host-shaped words. Inline code skips the bare
 * scan, where every `a.b` property access would read as a host. An `Origin:` or `Referer:` header
 * value is a header, not a host the request goes to, so it is left out.
 */
function hostsIn(command, { bare = true } = {}) {
  const hosts = new Set();
  const text = command.replace(/\b(?:origin|referer)\s*:\s*[^\s'"`]+/gi, ' ');
  for (const m of text.matchAll(URL_HOST)) hosts.add(normHost(m[1]));
  for (const m of text.matchAll(KEYED_HOST)) hosts.add(normHost(m[1]));
  for (const m of text.matchAll(CONNECT_HOST)) hosts.add(normHost(m[1]));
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

/** The mutating `aws` (and sam/cdk/serverless) calls a command holds, as `service operation` strings. */
function awsWrites(command) {
  const out = [];
  for (const m of command.matchAll(AWS_CALL)) {
    const toks = m[1].trim().split(/\s+/).filter(Boolean);
    const positional = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.startsWith('-')) {
        if (positional.length < 2 && AWS_VALUE_OPTS.has(t)) i++;
        continue;
      }
      positional.push(t);
    }
    if (positional.length < 2) continue;
    const [service, op] = positional.map((t) => t.toLowerCase());
    const verb = op.split('-')[0];
    const s3Write =
      service === 's3' && (S3_WRITES.has(op) || (op === 'cp' && /^s3:\/\//i.test(positional[positional.length - 1])));
    if (MUTATING_VERBS.has(verb) || s3Write) out.push(`${service} ${op}`);
  }
  for (const m of command.matchAll(IAC_CALL)) out.push(`${m[1].toLowerCase()} ${m[2].toLowerCase()}`);
  return out;
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const EXACT_HOST = /^(?:\d{1,3}(?:\.\d{1,3}){3}|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24})$/;

// "<words> from <Justin|Hunter>, <ISO UTC time>": the owner's GO as quoted to the main thread.
const GO_LINE = /^(\S.*?) from (Justin|Hunter), (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)$/;

/** The hosts one parsed external-targets file approves at `now`, or [] when any field is missing or invalid. */
function approvedTargets(doc, now) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return [];
  const { hosts, go, expiresAt } = doc;
  const g = typeof go === 'string' ? go.trim().match(GO_LINE) : null;
  if (!g) return [];
  if (!ISO.test(String(expiresAt))) return [];
  const from = Date.parse(g[3]);
  const to = Date.parse(expiresAt);
  if (!(from <= now && now < to)) return [];
  if (!Array.isArray(hosts) || hosts.length === 0) return [];
  if (!hosts.every((t) => typeof t === 'string' && EXACT_HOST.test(t))) return [];
  return hosts.map((t) => t.toLowerCase());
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

/** The decision for one white-hat tool call: `{ refuse: false }` or `{ refuse: true, reason }`. */
function decide({ toolName, toolInput, approved }) {
  const ti = toolInput || {};
  if (toolName === 'Write' || toolName === 'Edit' || toolName === 'NotebookEdit') {
    const p = String(ti.file_path || ti.notebook_path || '').replace(/\\/g, '/');
    if (path.posix.basename(p).toLowerCase() === TARGETS_FILE) {
      return { refuse: true, reason: `the external-targets file is the main thread's, written with the owner's GO quoted; the white-hat never writes it (${p}).` };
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
    return { refuse: true, reason: `a mutating AWS call (${writes.join(', ')}); the white-hat reads AWS only (get, list, describe), with --query naming the fields.` };
  }
  const calls = networkCalls(command);
  if (calls.length === 0) return { refuse: false };
  const hosts = hostsIn(command, { bare: calls.some((c) => c !== 'inline-code') });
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
    return { refuse: true, reason: `a shell request to ${where} that is not a GET, HEAD or OPTIONS (${why}). The local stack writes the production database (P-local-stack-real-posts), production checks are read only (EXTERNAL mode, O-1c), and a shell request skips the guard: send it through the walk harness's guarded request context (openGuardedRequest, packages/fleet-ops/e2e-local/walk/request-guard.js), as a fixture the brief names.` };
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
    const { root } = resolveReposRoot({ env: process.env, starts: [data.cwd || process.cwd()] });
    d = decide({ toolName: data.tool_name, toolInput: data.tool_input, approved: loadApproved(root) });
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

module.exports = { decide, networkCalls, hostsIn, awsWrites, shellWrite, approvedTargets, loadApproved, AGENT };
