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
//
// The scan reads the whole command text, wrappers and quoted inner shells included (`timeout 60
// curl`, `bash -lc 'aws lambda invoke ...'`), so it over-refuses rather than misses: a `grep curl`
// is read as a curl call. The agent searches with the Grep tool and reads with Read instead.
//
// The external-targets file: `$VIVREAL_REPOS/_ops/<release>/security/external-targets.json`,
// JSON `{ release, owner ("Justin"|"Hunter"), go (the owner's words, quoted), approvedAt,
// expiresAt (ISO UTC), targets: ["host", ...] }`. A file counts only when every field is
// present and valid and approvedAt <= now < expiresAt; a target is an exact hostname, no scheme,
// port, path or wildcard. Anything else in the file makes the whole file count for nothing.
//
// Fails open only before it knows the agent (an unreadable payload); once the caller is the
// white-hat, its own error refuses the call.
const fs = require('fs');
const path = require('path');

const AGENT = /^(?:vivreal-principal:)?white-hat$/;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const TARGETS_FILE = 'external-targets.json';
const OWNERS = new Set(['Justin', 'Hunter']);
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

/** The hosts one parsed external-targets file approves at `now`, or [] when any field is missing or invalid. */
function approvedTargets(doc, now) {
  if (!doc || typeof doc !== 'object') return [];
  const { release, owner, go, approvedAt, expiresAt, targets } = doc;
  if (typeof release !== 'string' || !release.trim()) return [];
  if (!OWNERS.has(owner)) return [];
  if (typeof go !== 'string' || !go.trim()) return [];
  if (!ISO.test(String(approvedAt)) || !ISO.test(String(expiresAt))) return [];
  const from = Date.parse(approvedAt);
  const to = Date.parse(expiresAt);
  if (!(from <= now && now < to)) return [];
  if (!Array.isArray(targets) || targets.length === 0) return [];
  if (!targets.every((t) => typeof t === 'string' && EXACT_HOST.test(t))) return [];
  return targets.map((t) => t.toLowerCase());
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

module.exports = { decide, networkCalls, hostsIn, awsWrites, approvedTargets, loadApproved, AGENT };
