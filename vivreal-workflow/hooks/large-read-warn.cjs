'use strict';
// PreToolUse WARNING (never a block) before a Read or Bash call that puts a whole large file into
// the context (process tune-up design section 4 item 4, lever T2). Every later call re-reads the
// context so far, and whole-file dumps through `cat`, `sed` and `git show` were 7.8B tokens of
// subagent context in 35 days; `ui-rules.md` alone was read whole 186 times at about 27 KB.
//
// It warns when the file is over LIMIT_BYTES (30 KB) and the call reads all of it:
//   - Read with no `limit` (a PDF `pages` read and an image are left alone);
//   - Bash `cat <file>`, `sed` printing every line (no `-n`, or `-n` with a bare `p`), or
//     `git show <ref>:<path>`, as the LAST stage of its pipeline with no output redirect, so its
//     output reaches the context. `cat f | head`, `sed -n '1,80p' f`, `sed -i`, `git show r:p |
//     sed -n 1,40p` and `cat f > g` are ranged or go elsewhere, and stay silent.
// The warning names `vr-section` and the ranged forms. It adds context only: no permissionDecision,
// so the call runs and the session's own permission rules still decide. Any error of its own is
// silence, never a refusal.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const LIMIT_BYTES = 30 * 1024;
const SKIP_READ_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.pdf', '.ipynb']);
const WRAPPERS = new Set(['timeout', 'command', 'nice', 'nohup', 'env', 'time', 'builtin']);

/**
 * A shell line as words and operators. Quotes are honoured (and removed) so `cat "a b.md"` is one
 * word; `&&`, `||`, `|`, `;`, newlines and redirects come back as operator tokens `{ op }`.
 */
function tokenize(line) {
  const out = [];
  let word = null;
  const push = () => {
    if (word !== null) out.push(word);
    word = null;
  };
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'" || c === '"') {
      const end = line.indexOf(c, i + 1);
      const stop = end < 0 ? line.length : end;
      word = (word || '') + line.slice(i + 1, stop);
      i = stop;
      continue;
    }
    if (c === '\\' && i + 1 < line.length && line[i + 1] !== '\n') {
      word = (word || '') + line[i + 1];
      i++;
      continue;
    }
    if (c === ' ' || c === '\t') {
      push();
      continue;
    }
    const two = line.slice(i, i + 2);
    if (two === '&&' || two === '||') {
      push();
      out.push({ op: two });
      i++;
      continue;
    }
    if (c === '>') {
      // `2> f` sends errors away and leaves stdout alone; `2>&1` and `>&2` only duplicate a stream.
      let fd = '1';
      if (word !== null && /^\d$/.test(word)) {
        fd = word;
        word = null;
      } else push();
      if (line[i + 1] === '&') {
        i++;
        while (i + 1 < line.length && /\d/.test(line[i + 1])) i++;
        continue;
      }
      if (line[i + 1] === '>') i++;
      out.push({ op: fd === '1' ? '>' : '2>' });
      continue;
    }
    if (c === '|' || c === ';' || c === '\n' || c === '<' || c === '&') {
      push();
      out.push({ op: c });
      continue;
    }
    word = (word || '') + c;
  }
  push();
  return out;
}

/** Commands (`{ words, redirected }`) grouped into pipelines, in order. */
function pipelines(line) {
  const result = [];
  let pipe = [];
  let cmd = { words: [], redirected: false };
  let pendingRedirect = null;
  const endCmd = () => {
    pipe.push(cmd);
    cmd = { words: [], redirected: false };
  };
  const endPipe = () => {
    endCmd();
    result.push(pipe);
    pipe = [];
  };
  for (const t of tokenize(line)) {
    if (typeof t === 'string') {
      if (pendingRedirect) {
        if (pendingRedirect === 'out') cmd.redirected = true;
        pendingRedirect = null;
        continue;
      }
      cmd.words.push(t);
      continue;
    }
    if (t.op === '|') endCmd();
    else if (t.op === '>' || t.op === '>>') pendingRedirect = 'out';
    else if (t.op === '<' || t.op === '2>') pendingRedirect = 'other';
    else endPipe();
  }
  endPipe();
  return result.map((p) => p.filter((c) => c.words.length || c.redirected)).filter((p) => p.length);
}

/** The words after wrappers (`timeout 60`, `env A=b`) and leading assignments. */
function stripWrappers(words) {
  let w = words.slice();
  for (;;) {
    if (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) w = w.slice(1);
    else if (w.length && WRAPPERS.has(w[0])) {
      w = w.slice(1);
      while (w.length && (w[0].startsWith('-') || /^\d+[smhd]?$/.test(w[0]) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0]))) w = w.slice(1);
    } else return w;
  }
}

function resolvePath(p, cwd) {
  let s = String(p);
  if (s.startsWith('~')) s = os.homedir() + s.slice(1);
  const msys = s.match(/^\/([a-zA-Z])\/(.*)$/);
  if (process.platform === 'win32' && msys) s = `${msys[1].toUpperCase()}:/${msys[2]}`;
  return path.resolve(cwd || process.cwd(), s);
}

function sizeOf(file) {
  try {
    const st = fs.statSync(file);
    return st.isFile() ? st.size : -1;
  } catch {
    return -1;
  }
}

/** A git child that reads its repository from `-C` alone: a hook's GIT_* variables would win. */
function blobSize(dir, spec) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^GIT_/i.test(k)) env[k] = v;
  env.GIT_TERMINAL_PROMPT = '0';
  try {
    const out = execFileSync('git', ['-C', dir, 'cat-file', '-s', spec], {
      env,
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const n = Number(out.trim());
    return Number.isFinite(n) ? n : -1;
  } catch {
    return -1;
  }
}

/** The whole-file reads one command makes, as `{ file, size, how }`, before the size filter. */
function commandReads(words, cwd) {
  const w = stripWrappers(words);
  if (!w.length) return [];
  const tool = path.basename(w[0]).replace(/\.exe$/i, '');
  if (tool === 'cat') {
    return w
      .slice(1)
      .filter((a) => !a.startsWith('-') || a === '-')
      .filter((a) => a !== '-')
      .map((a) => ({ file: resolvePath(a, cwd), how: '`cat`' }))
      .map((r) => ({ ...r, size: sizeOf(r.file) }));
  }
  if (tool === 'sed') {
    let quiet = false;
    let script = null;
    const files = [];
    for (let i = 1; i < w.length; i++) {
      const a = w[i];
      if (a === '-n' || a === '--quiet' || a === '--silent') quiet = true;
      else if (a === '-i' || a.startsWith('-i') || a.startsWith('--in-place') || a === '-f' || a.startsWith('--file')) return [];
      else if (a === '-e' || a === '--expression') {
        script = (script ? script + '\n' : '') + (w[++i] || '');
      } else if (a.startsWith('--expression=')) {
        script = (script ? script + '\n' : '') + a.slice('--expression='.length);
      } else if (/^-[a-zA-Z]+$/.test(a)) {
        if (a.includes('n')) quiet = true;
        if (a.includes('i')) return [];
      } else if (a.startsWith('-')) continue;
      else if (script === null) script = a;
      else files.push(a);
    }
    if (!files.length || script === null) return [];
    const trimmed = script.trim();
    // `sed 50q f` stops at a line; `sed -n '1,80p'` and `sed -n '/a/,/b/p'` print a range.
    const whole = quiet ? /^p?$/.test(trimmed) : !/(^|[;\n])\s*\d+\s*q/.test(trimmed);
    if (!whole) return [];
    return files.map((a) => {
      const file = resolvePath(a, cwd);
      return { file, size: sizeOf(file), how: '`sed` with no line range' };
    });
  }
  if (tool === 'git') {
    let dir = cwd;
    let i = 1;
    for (; i < w.length; i++) {
      if (w[i] === '-C') dir = resolvePath(w[++i] || '', dir);
      else if (w[i] === '-c') i++;
      else if (w[i].startsWith('-')) continue;
      else break;
    }
    if (w[i] !== 'show') return [];
    return w
      .slice(i + 1)
      .filter((a) => !a.startsWith('-') && /^[^:]*[^:\s]:[^:]/.test(a) && !/^[a-z]+:\/\//i.test(a))
      .map((spec) => ({ file: spec, size: blobSize(dir || process.cwd(), spec), how: '`git show` of a whole file' }));
  }
  return [];
}

/** Every whole-file read over the limit that a Bash command makes, its output reaching the context. */
function bashWarnings(command, startCwd) {
  let cwd = startCwd || process.cwd();
  const found = [];
  for (const pipe of pipelines(String(command || ''))) {
    const last = pipe[pipe.length - 1];
    const words = stripWrappers(last.words);
    if (pipe.length === 1 && words[0] === 'cd') {
      if (words[1]) cwd = resolvePath(words[1], cwd);
      continue;
    }
    if (last.redirected) continue;
    for (const r of commandReads(last.words, cwd)) if (r.size > LIMIT_BYTES) found.push(r);
  }
  return found;
}

function readWarnings(toolInput, cwd) {
  const ti = toolInput || {};
  if (ti.limit !== undefined && ti.limit !== null) return [];
  if (ti.pages) return [];
  if (!ti.file_path) return [];
  const file = resolvePath(ti.file_path, cwd);
  if (SKIP_READ_EXT.has(path.extname(file).toLowerCase())) return [];
  const size = sizeOf(file);
  return size > LIMIT_BYTES ? [{ file, size, how: 'a Read with no `limit`' }] : [];
}

function message(found) {
  const list = found.map((r) => `${r.file} (${Math.round(r.size / 1024)} KB, ${r.how})`).join('; ');
  return (
    `Large read, a warning only (the call runs): ${list}. That is over the 30 KB line, and every later ` +
    'call re-reads it from your context. Read the part you need instead: `vr-section <ref>:<path> ' +
    '<heading|row id>` (vivreal-hq agent tool), or a ranged read (Read with offset and limit, ' +
    "`sed -n '<a>,<b>p' <file>`, `git show <ref>:<path> | sed -n '<a>,<b>p'`). Process tune-up design " +
    'section 4, lever T2.'
  );
}

function decide(data) {
  const cwd = data.cwd || process.cwd();
  if (data.tool_name === 'Read') return readWarnings(data.tool_input, cwd);
  if (data.tool_name === 'Bash') return bashWarnings((data.tool_input || {}).command, cwd);
  return [];
}

function main() {
  let found = [];
  try {
    found = decide(JSON.parse(fs.readFileSync(0, 'utf8') || '{}'));
  } catch {
    return; // a warning hook never stands in the way
  }
  if (!found.length) return;
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: message(found) } }),
  );
}

if (require.main === module) {
  main();
  process.exit(0);
}

module.exports = { decide, bashWarnings, readWarnings, pipelines, tokenize, LIMIT_BYTES };
