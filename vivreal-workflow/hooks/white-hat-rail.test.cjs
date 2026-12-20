// Run: node --test vivreal-workflow/hooks/white-hat-rail.test.cjs
// REFUSE and ALLOW controls for white-hat-rail.cjs (process tune-up design section 5, review-1 B-6):
// one pair per refusal the design names (a network call off localhost without an owner-approved
// target, a mutating aws verb), plus the external-targets file the rail reads and never lets the
// agent write. Every case spawns the real hook with a real stdin payload shaped like the recorded
// PreToolUse input (fixtures/pretooluse-recorded.json).
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const HOOK = path.join(__dirname, 'white-hat-rail.cjs');
const RECORDED = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pretooluse-recorded.json'), 'utf8'));
const WHITE_HAT = 'vivreal-principal:white-hat';

// A scratch clone root: a vivreal-hq/.git folder makes VIVREAL_REPOS acceptable to repos-root.cjs.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-whitehat-'));
fs.mkdirSync(path.join(root, 'vivreal-hq', '.git'), { recursive: true });
const work = path.join(root, '_wt', 'probe');
fs.mkdirSync(work, { recursive: true });
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

function payload({ agentType = WHITE_HAT, toolName = 'Bash', toolInput }) {
  const p = { ...RECORDED.subagent, cwd: work, agent_id: 'a-1', tool_name: toolName, tool_input: toolInput };
  if (agentType === null) {
    delete p.agent_id;
    delete p.agent_type;
  } else p.agent_type = agentType;
  return p;
}

function run(input, env = {}) {
  const res = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, VIVREAL_REPOS: root, ...env },
  });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

const bash = (command, opts = {}) => run(payload({ ...opts, toolInput: { command, description: 'probe' } }));
const ps = (command) => run(payload({ toolName: 'PowerShell', toolInput: { command } }));

function assertRefused(stdout, rx) {
  assert.ok(stdout.length > 0, 'the rail printed nothing, so it did not refuse');
  const out = JSON.parse(stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse');
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /^Refused by the vivreal-workflow white-hat rail/);
  if (rx) assert.match(out.permissionDecisionReason, rx);
}
const assertAllowed = (stdout, label) => assert.equal(stdout, '', `refused: ${label}`);

function writeTargets(release, doc) {
  const dir = path.join(root, '_ops', release, 'security');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'external-targets.json'), JSON.stringify(doc));
  return () => fs.rmSync(path.join(root, '_ops', release), { recursive: true, force: true });
}
const hour = 3600 * 1000;
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
function validTargets(over = {}) {
  return {
    release: 'E',
    owner: 'Justin',
    go: 'Take the external checks on these hosts',
    approvedAt: iso(Date.now() - hour),
    expiresAt: iso(Date.now() + hour),
    targets: ['www.example-approved.io'],
    ...over,
  };
}

// ---------------------------------------------------------------- who the rail applies to

test('REFUSE: the white-hat curling a production host, on the recorded subagent payload shape', () => {
  assertRefused(bash('curl -sI https://api.vivreal.io/health'), /api\.vivreal\.io/);
});

test('ALLOW: the same command from another subagent type, and from the main thread, passes untouched', () => {
  assertAllowed(bash('curl -sI https://api.vivreal.io/health', { agentType: 'vivreal-principal:coder' }), 'coder');
  assertAllowed(bash('curl -sI https://api.vivreal.io/health', { agentType: null }), 'main thread');
});

test('ALLOW: an unreadable payload passes (the rail cannot tell the agent)', () => {
  const res = spawnSync(process.execPath, [HOOK], { input: 'not json', encoding: 'utf8' });
  assert.equal(res.status, 0);
  assert.equal(res.stdout, '');
});

test('ALLOW: the white-hat\'s Read and Grep calls are not judged', () => {
  assertAllowed(run(payload({ toolName: 'Read', toolInput: { file_path: path.join(work, 'x.md') } })), 'Read');
  assertAllowed(run(payload({ toolName: 'Grep', toolInput: { pattern: 'curl https://x.io' } })), 'Grep');
});

// ---------------------------------------------------------------- network calls

const NET_REFUSE = [
  ['curl to production', 'curl -s https://client.vivreal.io/tenant/x'],
  ['wget to production', 'wget -qO- https://www.vivreal.io/'],
  ['curl behind timeout', 'timeout 60 curl -sI https://secure.vivreal.io/'],
  ['curl in a WSL login shell', "wsl.exe -e bash -lc 'cd /mnt/c/x && curl -sI https://secure.vivreal.io/'"],
  ['a bare host with no scheme', 'curl -sI vivreal.io'],
  ['a raw IP', 'curl -s http://10.0.0.12:8080/'],
  ['one local and one production host', 'curl -s http://localhost:3100/a https://evil.example.com/b'],
  ['a host it cannot see', 'curl -s "$TARGET_URL"'],
  ['a host built from a variable', 'curl -s "https://$HOST/path"'],
  ['nc to a host', 'nc -vz db.example.com 27017'],
  ['dig of a production name', 'dig +short vivreal.io MX'],
  ['openssl s_client', 'openssl s_client -connect secure.vivreal.io:443 </dev/null'],
  ['a node one-liner with fetch', "node -e \"fetch('https://secure.vivreal.io/x').then(r=>console.log(r.status))\""],
  ['a node one-liner with https.get', "node -e \"require('https').get({hostname:'api.vivreal.io',path:'/'})\""],
  ['a python one-liner with requests', "python -c \"import requests; print(requests.get('https://api.vivreal.io').status_code)\""],
  ['a node one-liner whose host it cannot see', "node -e \"fetch(process.env.U).then(r=>r.text())\""],
];
for (const [name, command] of NET_REFUSE) {
  test(`REFUSE network: ${name}`, () => assertRefused(bash(command)));
}

test('REFUSE network: PowerShell Invoke-WebRequest and irm to production', () => {
  assertRefused(ps('Invoke-WebRequest -Uri https://www.vivreal.io/ -Method Head'));
  assertRefused(ps('irm https://api.vivreal.io/health'));
});

const NET_ALLOW = [
  ['curl to localhost', 'curl -sI http://localhost:3100/app'],
  ['curl to 127.0.0.1', 'curl -s http://127.0.0.1:4600/health'],
  ['curl to a bare localhost with a port', 'curl -s localhost:3100/app'],
  ['an output file is not a host', 'curl -s -o out.json http://localhost:3100/x'],
  // A GET since run 5's ruling: an OPTIONS to the local stack is not a plain GET or HEAD.
  ['an Origin header names a host the request does not go to', 'curl -s -H "Origin: https://www.vivreal.io" http://localhost:4600/tenant/x'],
  ['wget to localhost', 'wget -qO- http://localhost:3100/'],
  ['a node one-liner to 127.0.0.1', "node -e \"fetch('http://127.0.0.1:4600/').then(r=>console.log(r.status))\""],
  ['a python one-liner to localhost', "python -c \"import urllib.request as u; print(u.urlopen('http://localhost:3100').status)\""],
  ['a node one-liner with no network module', "node -e \"console.log(require('fs').readdirSync('.').length)\""],
  ['a node script run by path (the walk harness)', 'node packages/fleet-ops/e2e-local/walk/run.js --phase security'],
  ['git and gh are not network tools here', 'git -C /x log --oneline -3 && gh pr diff 12'],
];
for (const [name, command] of NET_ALLOW) {
  test(`ALLOW network: ${name}`, () => assertAllowed(bash(command), command));
}

test('ALLOW network: PowerShell Invoke-WebRequest to localhost', () => {
  assertAllowed(ps('Invoke-WebRequest -Uri http://localhost:3100/app -Method Head'), 'iwr localhost');
});

// ---------------------------------------------------------------- the local stack: reads only
// Main-thread ruling for run 5 (2026-12-20T17:38:40Z, on review-1 B-6): the local stack writes the
// production database, so a shell request to it is a plain GET or HEAD, and anything else is sent
// to the walk harness's guarded request context.

const LOCAL_WRITE_REFUSE = [
  ['curl -X POST', 'curl -s -X POST http://localhost:4600/tenant/posts'],
  ['curl -XPOST in one token', 'curl -s -XPOST http://127.0.0.1:4600/tenant/posts'],
  ['curl -sX DELETE in a cluster', 'curl -sX DELETE http://localhost:4600/tenant/posts/1'],
  ['curl --request PUT', 'curl --request PUT http://localhost:4600/tenant/x'],
  ['curl --request=PATCH', 'curl --request=PATCH http://localhost:4600/tenant/x'],
  ['curl -X with a quoted lowercase method', "curl -X 'post' http://localhost:4600/x"],
  ['curl -X OPTIONS', 'curl -s -X OPTIONS -H "Origin: https://www.vivreal.io" http://localhost:4600/tenant/x'],
  ['curl -X with a method it cannot see', 'curl -X "$METHOD" http://localhost:4600/x'],
  ['curl -d (POST by default)', "curl -s -d '{\"a\":1}' http://localhost:4600/tenant/x"],
  ['curl -sd in a cluster', 'curl -sd @body.json http://localhost:4600/tenant/x'],
  ['curl --data-raw', "curl --data-raw 'a=1' http://localhost:4600/x"],
  ['curl --data-binary=', 'curl --data-binary=@f http://localhost:4600/x'],
  ['curl --json', "curl --json '{}' http://localhost:4600/x"],
  ['curl -F form upload', 'curl -F file=@a.png http://localhost:4600/upload'],
  ['curl -T upload', 'curl -T a.txt http://localhost:4600/upload'],
  ['curl -X GET with a body and no -G', 'curl -X GET -d a=1 http://localhost:4600/x'],
  ['curl POST behind timeout', 'timeout 60 curl -s -X POST http://localhost:4600/x'],
  ['curl POST in a WSL login shell', "wsl.exe -e bash -lc 'cd /mnt/c/x && curl -X POST http://localhost:4600/x'"],
  ['wget --post-data', "wget -qO- --post-data='a=1' http://localhost:3100/x"],
  ['wget --method=PUT', 'wget --method=PUT http://localhost:3100/x'],
  ['wget --body-file', 'wget --method GET --body-file=b.json http://localhost:3100/x'],
  ['nc to the local stack (raw bytes)', 'printf "POST / HTTP/1.1\\r\\n\\r\\n" | nc localhost 4600'],
  ['a node one-liner with method POST', "node -e \"fetch('http://localhost:4600/x',{method:'POST'}).then(r=>console.log(r.status))\""],
  ['a node one-liner with a body and no method', "node -e \"fetch('http://localhost:4600/x',{body:'a'})\""],
  ['a node http.request with method DELETE', "node -e \"require('http').request({hostname:'localhost',port:4600,method:'DELETE'}).end()\""],
  ['a node one-liner with axios.post', "node -e \"require('axios').post('http://localhost:4600/x',{})\""],
  ['a python one-liner with requests.post', "python -c \"import requests; requests.post('http://localhost:4600/x')\""],
  ['a python urllib Request with data', "python -c \"import urllib.request as u; u.urlopen(u.Request('http://127.0.0.1:4600/x', data=b'a'))\""],
  ['a python requests.request PUT', "python3 -c \"import requests; requests.request('PUT','http://localhost:4600/x')\""],
];
for (const [name, command] of LOCAL_WRITE_REFUSE) {
  test(`REFUSE local write: ${name}`, () => assertRefused(bash(command), /not a plain GET or HEAD[\s\S]*guarded request context/));
}

test('REFUSE local write: PowerShell -Method Post, -Body and -InFile to the local stack', () => {
  assertRefused(ps('Invoke-WebRequest -Uri http://localhost:4600/x -Method Post'), /guarded request context/);
  assertRefused(ps('irm http://localhost:4600/x -Body @{a=1}'), /guarded request context/);
  assertRefused(ps('Invoke-RestMethod -Uri http://localhost:4600/x -InFile a.json'), /guarded request context/);
  assertRefused(ps('iwr http://localhost:4600/x -Meth Delete'), /guarded request context/);
});

const LOCAL_READ_ALLOW = [
  ['curl -X GET', 'curl -s -X GET http://localhost:4600/tenant/x'],
  ['curl --request HEAD', 'curl --request HEAD http://localhost:3100/app'],
  ['curl -I (HEAD)', 'curl -sI http://localhost:3100/app'],
  ['curl -G -d (a GET with a query)', 'curl -sG -d q=1 http://localhost:4600/search'],
  ['curl --get --data-urlencode', "curl --get --data-urlencode 'q=a b' http://localhost:4600/search"],
  ['curl -b (a cookie jar, not a body)', 'curl -s -b cookies.txt http://localhost:3100/app'],
  ['curl -o with an attached file name holding a d', 'curl -s -odata.json http://localhost:3100/x'],
  ['curl -w format and -x proxy values', "curl -s -w '%{http_code}' -x http://127.0.0.1:8888 http://localhost:3100/x"],
  ['curl piped to grep -F (another command)', 'curl -s http://localhost:3100/x | grep -F "-d"'],
  ['wget a GET', 'wget -qO- http://localhost:3100/'],
  ['a node one-liner with method GET', "node -e \"fetch('http://localhost:4600/x',{method:'GET'}).then(r=>r.json()).then(data=>console.log(data))\""],
  ['a python one-liner reading with urlopen', "python -c \"import urllib.request as u; print(u.urlopen('http://localhost:3100').status)\""],
  ['a python one-liner with requests.get and params', "python -c \"import requests; print(requests.get('http://localhost:4600/x', params={'q': 1}).status_code)\""],
  ['dig of localhost (DNS, no request)', 'dig +short localhost'],
];
for (const [name, command] of LOCAL_READ_ALLOW) {
  test(`ALLOW local read: ${name}`, () => assertAllowed(bash(command), command));
}

test('ALLOW local read: PowerShell -Method Get and Head to the local stack', () => {
  assertAllowed(ps('Invoke-WebRequest -Uri http://localhost:3100/app -Method Get'), 'iwr get');
  assertAllowed(ps('irm http://127.0.0.1:4600/health -Method Head'), 'irm head');
});

test('ALLOW: another agent type posting to the local stack passes untouched (the rail is the white-hat\'s)', () => {
  assertAllowed(bash('curl -s -X POST http://localhost:4600/x', { agentType: 'vivreal-principal:coder' }), 'coder');
});

// ---------------------------------------------------------------- the owner-approved target list

test('ALLOW: a host in a current owner-approved external-targets file', () => {
  const cleanup = writeTargets('E', validTargets());
  try {
    assertAllowed(bash('curl -sI https://www.example-approved.io/'), 'approved');
    assertAllowed(bash('dig +short www.example-approved.io TXT'), 'approved dig');
    // The file approves that host only.
    assertRefused(bash('curl -sI https://api.example-approved.io/'), /api\.example-approved\.io/);
  } finally {
    cleanup();
  }
});

const TARGETS_REFUSE = [
  ['expired', { expiresAt: iso(Date.now() - 60 * 1000) }],
  ['not yet approved', { approvedAt: iso(Date.now() + hour), expiresAt: iso(Date.now() + 2 * hour) }],
  ['no GO quoted', { go: '' }],
  ['an owner who is not Justin or Hunter', { owner: 'Claude' }],
  ['no release', { release: '' }],
  ['a time that is not ISO UTC', { expiresAt: 'tomorrow' }],
  ['a wildcard target', { targets: ['*.example-approved.io'] }],
  ['a target with a scheme', { targets: ['https://www.example-approved.io'] }],
  ['one invalid target among valid ones', { targets: ['www.example-approved.io', 'bad host'] }],
];
for (const [name, over] of TARGETS_REFUSE) {
  test(`REFUSE: an external-targets file that is ${name} approves nothing`, () => {
    const cleanup = writeTargets('E', validTargets(over));
    try {
      assertRefused(bash('curl -sI https://www.example-approved.io/'), /owner-approved external-targets/);
    } finally {
      cleanup();
    }
  });
}

test('REFUSE: an external-targets file outside _ops/<release>/security/ approves nothing', () => {
  const dir = path.join(root, '_ops', 'E');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'external-targets.json'), JSON.stringify(validTargets()));
  try {
    assertRefused(bash('curl -sI https://www.example-approved.io/'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('REFUSE: the white-hat writing or naming the external-targets file', () => {
  const file = path.join(root, '_ops', 'E', 'security', 'external-targets.json');
  assertRefused(run(payload({ toolName: 'Write', toolInput: { file_path: file, content: '{}' } })), /main thread/);
  assertRefused(run(payload({ toolName: 'Edit', toolInput: { file_path: file, old_string: 'a', new_string: 'b' } })), /main thread/);
  assertRefused(bash(`echo '{}' > "${file.replace(/\\/g, '/')}"`), /external-targets/);
});

test('ALLOW: the white-hat writing its own findings file', () => {
  const file = path.join(root, '_ops', 'E', 'security', 'white-hat-RELEASE-1.md');
  assertAllowed(run(payload({ toolName: 'Write', toolInput: { file_path: file, content: '# findings' } })), 'findings');
});

// ---------------------------------------------------------------- aws writes

const AWS_REFUSE = [
  'aws lambda create-function --function-name x',
  'aws s3api put-object --bucket b --key k',
  'aws cloudformation delete-stack --stack-name s',
  'aws lambda update-function-code --function-name x',
  'aws iam attach-role-policy --role-name r --policy-arn p',
  'aws iam detach-role-policy --role-name r --policy-arn p',
  'aws lambda invoke --function-name x out.json',
  'aws stepfunctions start-execution --state-machine-arn a',
  'aws ec2 stop-instances --instance-ids i-1',
  'aws ecs run-task --cluster c',
  'aws ses send-email --from a',
  'aws sns publish --topic-arn t --message m',
  'aws lambda tag-resource --resource r --tags a=b',
  'aws cloudformation deploy --template-file t.yaml --stack-name s',
  'aws s3 rm s3://bucket/key',
  'aws s3 sync ./dir s3://bucket/',
  'aws s3 cp ./file.txt s3://bucket/file.txt',
  'aws --region us-east-1 lambda invoke --function-name x out.json',
  "wsl.exe -e bash -lc 'cd /mnt/c/x && aws sqs send-message --queue-url q --message-body m'",
  'timeout 60 aws.exe events put-events --entries file://e.json',
  'sam deploy --stack-name s',
  'npx cdk deploy',
];
for (const command of AWS_REFUSE) {
  test(`REFUSE aws: ${command}`, () => assertRefused(bash(command), /mutating AWS call/));
}

const AWS_ALLOW = [
  "aws lambda get-function --function-name x --query 'Configuration.Runtime'",
  'aws lambda list-functions --query "Functions[].FunctionName"',
  'aws cloudformation describe-stacks --stack-name s --query "Stacks[0].StackStatus"',
  'aws s3 ls s3://bucket/',
  'aws s3 cp s3://bucket/key ./local.json',
  'aws --region us-east-1 logs filter-log-events --log-group-name g --limit 5',
  'aws sts get-caller-identity --query Account',
];
for (const command of AWS_ALLOW) {
  test(`ALLOW aws: ${command}`, () => assertAllowed(bash(command), command));
}

// ---------------------------------------------------------------- registration

test('hooks.json runs the rail before Bash, PowerShell, Write, Edit and NotebookEdit', () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(__dirname, 'hooks.json'), 'utf8')).hooks.PreToolUse;
  const entry = hooks.find((h) => h.hooks.some((x) => /white-hat-rail\.cjs/.test(x.command)));
  assert.ok(entry, 'no PreToolUse entry runs white-hat-rail.cjs');
  const matched = new RegExp(`^(?:${entry.matcher})$`);
  for (const tool of ['Bash', 'PowerShell', 'Write', 'Edit', 'NotebookEdit']) assert.ok(matched.test(tool), tool);
  // A positive control on the same read: the owner-checkout guard's entry is found the same way.
  assert.ok(hooks.some((h) => h.hooks.some((x) => /owner-checkout-guard\.cjs/.test(x.command))));
});
