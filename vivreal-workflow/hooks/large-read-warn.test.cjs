// Run: node --test vivreal-workflow/hooks/large-read-warn.test.cjs
// WARN and SILENT controls for large-read-warn.cjs (process tune-up design section 4 item 4): it
// warns, never blocks, when a Read with no limit or a Bash cat, sed with no range or git show of a
// whole file puts a file over 30 KB in the context, and stays silent on a ranged read and on a file
// under 30 KB. Every case spawns the real hook with a payload shaped like the recorded PreToolUse
// input (fixtures/pretooluse-recorded.json).
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const HOOK = path.join(__dirname, 'large-read-warn.cjs');
const RECORDED = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pretooluse-recorded.json'), 'utf8'));

// A scratch repository holding one file over the line and one under it, committed so `git show`
// can read them. Every git child drops the caller's GIT_* variables, which a hook exports.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-largeread-'));
const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-largeread-cwd-'));
test.after(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(elsewhere, { recursive: true, force: true });
});
const BIG = path.join(dir, 'big.md');
const SMALL = path.join(dir, 'small.md');
const JUST_UNDER = path.join(dir, 'just-under.md');
const PICTURE = path.join(dir, 'shot.png');
fs.writeFileSync(BIG, '## a heading line for the big file\n'.repeat(1200)); // about 42 KB
fs.writeFileSync(SMALL, 'small\n'.repeat(1000)); // about 6 KB
fs.writeFileSync(JUST_UNDER, 'x'.repeat(30 * 1024)); // exactly the line, not over it
fs.writeFileSync(PICTURE, Buffer.alloc(64 * 1024));
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
const git = (...args) =>
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'core.autocrlf=false', ...args], {
    cwd: dir,
    env: gitEnv,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
git('init', '-q');
git('add', 'big.md', 'small.md');
git('commit', '-q', '-m', 'fixture');

const fwd = (p) => p.replace(/\\/g, '/');

function run(toolName, toolInput, cwd = dir) {
  const input = { ...RECORDED.subagent, cwd, tool_name: toolName, tool_input: toolInput };
  const res = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(input), encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}
const bash = (command, cwd) => run('Bash', { command, description: 'probe' }, cwd);

function assertWarned(stdout, rx) {
  assert.ok(stdout.length > 0, 'the hook printed nothing, so it did not warn');
  const out = JSON.parse(stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse');
  // A warning, never a block: no decision at all, so the session's own permission rules decide.
  assert.equal(out.permissionDecision, undefined);
  assert.equal(out.permissionDecisionReason, undefined);
  assert.match(out.additionalContext, /^Large read, a warning only \(the call runs\)/);
  assert.match(out.additionalContext, /vr-section <ref>:<path>/);
  if (rx) assert.match(out.additionalContext, rx);
}
const assertSilent = (stdout, label) => assert.equal(stdout, '', `warned: ${label}`);

// ---------------------------------------------------------------- Read

test('WARN: a Read of a file over 30 KB with no limit', () => {
  assertWarned(run('Read', { file_path: BIG }), /big\.md \(\d+ KB, a Read with no `limit`\)/);
});

test('WARN: a Read with an offset but no limit still reads to the end', () => {
  assertWarned(run('Read', { file_path: BIG, offset: 10 }));
});

test('SILENT: a Read with a limit, a small file, a file of exactly 30 KB, a missing file, an image', () => {
  assertSilent(run('Read', { file_path: BIG, offset: 1, limit: 80 }), 'limit');
  assertSilent(run('Read', { file_path: SMALL }), 'small');
  assertSilent(run('Read', { file_path: JUST_UNDER }), 'at the line');
  assertSilent(run('Read', { file_path: path.join(dir, 'absent.md') }), 'absent');
  assertSilent(run('Read', { file_path: PICTURE }), 'image');
});

// ---------------------------------------------------------------- Bash

const BASH_WARN = [
  ['cat of the file', 'cat big.md'],
  ['cat by absolute, quoted path from another folder', `cat "${fwd(BIG)}"`, elsewhere],
  ['cat after a cd into the folder', `cd "${fwd(dir)}" && cat big.md`, elsewhere],
  ['cat of a small and a big file', 'cat small.md big.md'],
  ['cat behind timeout', 'timeout 60 cat big.md'],
  ['cat with its errors sent away', 'cat big.md 2>/dev/null'],
  ['cat as the last stage after a first command', 'echo start; cat -n big.md'],
  ['sed with a substitution prints every line', "sed 's/a/b/' big.md"],
  ['sed -n with a bare p', 'sed -n p big.md'],
  ['git show of a whole file', 'git show HEAD:big.md'],
  ['git -C show from another folder', `git -C "${fwd(dir)}" show HEAD:big.md`, elsewhere],
];
for (const [name, command, cwd] of BASH_WARN) {
  test(`WARN bash: ${name}`, () => assertWarned(bash(command, cwd), /big\.md/));
}

test('WARN bash: the message names how the file was read', () => {
  assertWarned(bash('cat big.md'), /`cat`/);
  assertWarned(bash('sed -n p big.md'), /`sed` with no line range/);
  assertWarned(bash('git show HEAD:big.md'), /`git show` of a whole file/);
});

const BASH_SILENT = [
  ['cat of a small file', 'cat small.md'],
  ['cat piped to head', 'cat big.md | head -50'],
  ['cat piped to grep', 'cat big.md | grep heading'],
  ['cat into another file', 'cat big.md > copy.md'],
  ['sed -n with a line range', "sed -n '1,80p' big.md"],
  ['sed -n with a pattern range', "sed -n '/^## a/,/^## b/p' big.md"],
  ['sed that quits at a line', 'sed 50q big.md'],
  ['sed -i editing in place', "sed -i 's/a/b/' big.md"],
  ['sed reading stdin', 'printf x | sed s/x/y/'],
  ['git show of a small file', 'git show HEAD:small.md'],
  ['git show piped to a ranged sed', "git show HEAD:big.md | sed -n '1,40p'"],
  ['git show of a commit, no path', 'git show --stat HEAD'],
  ['head and wc read part or nothing', 'head -c 100 big.md && wc -c big.md'],
  ['a cd that leaves the folder', `cd "${fwd(elsewhere)}" && cat big.md`],
  ['a command with no file read', 'git status --short && npm test'],
];
for (const [name, command] of BASH_SILENT) {
  test(`SILENT bash: ${name}`, () => assertSilent(bash(command), command));
}

test('SILENT: other tools, and an unreadable payload', () => {
  assertSilent(run('Grep', { pattern: 'x', path: BIG }), 'grep');
  assertSilent(run('Edit', { file_path: BIG, old_string: 'a', new_string: 'b' }), 'edit');
  const res = spawnSync(process.execPath, [HOOK], { input: 'not json', encoding: 'utf8' });
  assert.equal(res.status, 0);
  assert.equal(res.stdout, '');
});

// ---------------------------------------------------------------- registration

test('hooks.json runs the warning before Read and Bash, with no deny path', () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(__dirname, 'hooks.json'), 'utf8')).hooks.PreToolUse;
  const entry = hooks.find((h) => h.hooks.some((x) => /large-read-warn\.cjs/.test(x.command)));
  assert.ok(entry, 'no PreToolUse entry runs large-read-warn.cjs');
  const matched = new RegExp(`^(?:${entry.matcher})$`);
  for (const tool of ['Read', 'Bash']) assert.ok(matched.test(tool), tool);
  // A positive control on the same read: the white-hat rail's entry is found the same way.
  assert.ok(hooks.some((h) => h.hooks.some((x) => /white-hat-rail\.cjs/.test(x.command))));
  assert.doesNotMatch(fs.readFileSync(HOOK, 'utf8'), /permissionDecision:/);
});
