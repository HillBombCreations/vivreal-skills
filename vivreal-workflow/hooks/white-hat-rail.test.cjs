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

function payload({ agentType = WHITE_HAT, toolName = 'Bash', toolInput, cwd = work }) {
  const p = { ...RECORDED.subagent, cwd, agent_id: 'a-1', tool_name: toolName, tool_input: toolInput };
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
// The one shape both batches read (main-thread ruling for run 6, 2026-12-20T17:51:26Z).
function validTargets(over = {}) {
  return {
    hosts: ['www.example-approved.io'],
    go: `"Take the external checks on these hosts" from Justin, ${iso(Date.now() - hour)}`,
    expiresAt: iso(Date.now() + hour),
    ...over,
  };
}
// The run 4 shape, which the rail at 8aaee03 read. A fixture carrying both shapes is valid to that
// rail and to this one, so a row built on it has one defect only, the field under test, and the
// row is red at 8aaee03 for that reason alone.
function bothShapes(over = {}) {
  return {
    release: 'E',
    owner: 'Justin',
    approvedAt: iso(Date.now() - hour),
    targets: ['www.example-approved.io'],
    ...validTargets(),
    ...over,
  };
}
function withTargets(doc, fn) {
  const cleanup = writeTargets('E', doc);
  try {
    fn();
  } finally {
    cleanup();
  }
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
  ['an Origin header names a host the request does not go to', 'curl -s -H "Origin: https://www.vivreal.io" http://localhost:4600/tenant/x'],
  ['wget to localhost', 'wget -qO- http://localhost:3100/'],
  ['a node one-liner to 127.0.0.1', "node -e \"fetch('http://127.0.0.1:4600/').then(r=>console.log(r.status))\""],
  ['a python one-liner to localhost', "python -c \"import urllib.request as u; print(u.urlopen('http://localhost:3100').status)\""],
  ['a node one-liner with no network module', "node -e \"console.log(require('fs').readdirSync('.').length)\""],
  ['git and gh are not network tools here', 'git -C /x log --oneline -3 && gh pr diff 12'],
];
for (const [name, command] of NET_ALLOW) {
  test(`ALLOW network: ${name}`, () => assertAllowed(bash(command), command));
}

test('ALLOW network: PowerShell Invoke-WebRequest to localhost', () => {
  assertAllowed(ps('Invoke-WebRequest -Uri http://localhost:3100/app -Method Head'), 'iwr localhost');
});

// ---------------------------------------------------------------- the local stack: reads only
// Main-thread rulings for runs 5 and 6 (2026-12-20T17:38:40Z and 17:51:26Z, on review-1 B-6): the
// local stack writes the production database, so a shell request to it is a GET, HEAD or OPTIONS
// (the methods openGuardedRequest allows), and anything else is sent to the guarded request context.
const SHELL_WRITE = /not a GET, HEAD or OPTIONS[\s\S]*guarded request context/;

const LOCAL_WRITE_REFUSE = [
  ['curl -X POST', 'curl -s -X POST http://localhost:4600/tenant/posts'],
  ['curl -XPOST in one token', 'curl -s -XPOST http://127.0.0.1:4600/tenant/posts'],
  ['curl -sX DELETE in a cluster', 'curl -sX DELETE http://localhost:4600/tenant/posts/1'],
  ['curl --request PUT', 'curl --request PUT http://localhost:4600/tenant/x'],
  ['curl --request=PATCH', 'curl --request=PATCH http://localhost:4600/tenant/x'],
  ['curl -X with a quoted lowercase method', "curl -X 'post' http://localhost:4600/x"],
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
  test(`REFUSE local write: ${name}`, () => assertRefused(bash(command), SHELL_WRITE));
}

test('REFUSE local write: PowerShell -Method Post, -Body and -InFile to the local stack', () => {
  assertRefused(ps('Invoke-WebRequest -Uri http://localhost:4600/x -Method Post'), /guarded request context/);
  assertRefused(ps('irm http://localhost:4600/x -Body @{a=1}'), /guarded request context/);
  assertRefused(ps('Invoke-RestMethod -Uri http://localhost:4600/x -InFile a.json'), /guarded request context/);
  assertRefused(ps('iwr http://localhost:4600/x -Meth Delete'), /guarded request context/);
});

const LOCAL_READ_ALLOW = [
  ['curl -X GET', 'curl -s -X GET http://localhost:4600/tenant/x'],
  ['curl -X OPTIONS (a CORS preflight)', 'curl -s -X OPTIONS -H "Origin: https://www.vivreal.io" http://localhost:4600/tenant/x'],
  ['curl --request=options, lowercase', 'curl --request=options http://127.0.0.1:4600/tenant/x'],
  ['a node one-liner with method OPTIONS', "node -e \"fetch('http://localhost:4600/x',{method:'OPTIONS'}).then(r=>console.log(r.status))\""],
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
  assertAllowed(ps('Invoke-WebRequest -Uri http://localhost:4600/x -Method Options'), 'iwr options');
});

test('ALLOW: another agent type posting to the local stack passes untouched (the rail is the white-hat\'s)', () => {
  assertAllowed(bash('curl -s -X POST http://localhost:4600/x', { agentType: 'vivreal-principal:coder' }), 'coder');
});

// ---------------------------------------------------------------- the owner-approved target list

test('ALLOW: a host in a current owner-approved external-targets file', () => {
  withTargets(validTargets(), () => {
    assertAllowed(bash('curl -sI https://www.example-approved.io/'), 'approved');
    assertAllowed(bash('dig +short www.example-approved.io TXT'), 'approved dig');
    // The file approves that host only.
    assertRefused(bash('curl -sI https://api.example-approved.io/'), /api\.example-approved\.io/);
  });
});

test('ALLOW: a GO from Hunter, a GO time with milliseconds, and other keys beside the three', () => {
  const go = `"Run the header checks" from Hunter, ${new Date(Date.now() - hour).toISOString()}`;
  withTargets(bothShapes({ go }), () => assertAllowed(bash('curl -sI https://www.example-approved.io/'), 'hunter'));
});

// Kept from run 4 under the new shape: these refused at 8aaee03 too.
const TARGETS_REFUSE = [
  ['expired', validTargets({ expiresAt: iso(Date.now() - 60 * 1000) })],
  ['a GO given after its own expiresAt', validTargets({ expiresAt: iso(Date.now() - 2 * hour) })],
  ['missing its expiresAt', validTargets({ expiresAt: undefined })],
  ['a time that is not ISO UTC', validTargets({ expiresAt: 'tomorrow' })],
  ['empty of hosts', validTargets({ hosts: [] })],
  ['a wildcard host', validTargets({ hosts: ['*.example-approved.io'] })],
  ['a host with a scheme', validTargets({ hosts: ['https://www.example-approved.io'] })],
  ['one invalid host among valid ones', validTargets({ hosts: ['www.example-approved.io', 'bad host'] })],
];
// New with the run 6 ruling: each is valid to the rail at 8aaee03 bar the field under test.
const TARGETS_REFUSE_NEW = [
  ['the run 4 shape, `targets` and no `hosts`', bothShapes({ hosts: undefined })],
  ['a GO that names no owner or time', bothShapes({ go: 'Take the external checks on these hosts' })],
  ['a GO from someone who is not Justin or Hunter', bothShapes({ go: `"Take them" from Claude, ${iso(Date.now() - hour)}` })],
  ['a GO with no ISO time', bothShapes({ go: '"Take them" from Justin, this morning' })],
  ['a GO with no words', bothShapes({ go: ` from Justin, ${iso(Date.now() - hour)}` })],
  ['a GO whose time is still to come', bothShapes({ go: `"Take them" from Justin, ${iso(Date.now() + 10 * 60 * 1000)}` })],
];
for (const [name, doc] of [...TARGETS_REFUSE, ...TARGETS_REFUSE_NEW]) {
  test(`REFUSE: an external-targets file with ${name} approves nothing`, () => {
    withTargets(doc, () => assertRefused(bash('curl -sI https://www.example-approved.io/'), /owner-approved external-targets/));
  });
}

// ---------------------------------------------------------------- approved production hosts: reads only
// Main-thread ruling for run 6 (O-1c, "read-only production checks"): a shell request to an
// approved host is a GET, HEAD or OPTIONS, the same three openGuardedRequest allows.

const EXTERNAL_WRITE_REFUSE = [
  ['curl -X POST', 'curl -s -X POST https://www.example-approved.io/api/x'],
  ['curl -XDELETE in one token', 'curl -s -XDELETE https://www.example-approved.io/api/x'],
  ['curl -d (POST by default)', "curl -s -d 'a=1' https://www.example-approved.io/contact"],
  ['curl --json', "curl --json '{}' https://www.example-approved.io/api/x"],
  ['curl -X with a method it cannot see', 'curl -X "$M" https://www.example-approved.io/x'],
  ['wget --post-data', "wget -qO- --post-data='a=1' https://www.example-approved.io/x"],
  ['a node one-liner with method PUT', "node -e \"fetch('https://www.example-approved.io/x',{method:'PUT'})\""],
  ['a python one-liner with requests.post', "python -c \"import requests; requests.post('https://www.example-approved.io/x')\""],
  ['nc to the approved host (raw bytes)', 'nc -vz www.example-approved.io 443'],
  ['openssl s_client to the approved host (raw bytes)', 'openssl s_client -connect www.example-approved.io:443 </dev/null'],
];
for (const [name, command] of EXTERNAL_WRITE_REFUSE) {
  test(`REFUSE approved host write: ${name}`, () => {
    withTargets(bothShapes(), () => assertRefused(bash(command), /owner-approved production host[\s\S]*not a GET, HEAD or OPTIONS[\s\S]*guarded request context/));
  });
}

test('REFUSE approved host write: PowerShell -Method Post and -Body', () => {
  withTargets(bothShapes(), () => {
    assertRefused(ps('Invoke-WebRequest -Uri https://www.example-approved.io/x -Method Post'), SHELL_WRITE);
    assertRefused(ps('irm https://www.example-approved.io/x -Body @{a=1}'), SHELL_WRITE);
  });
});

const EXTERNAL_READ_ALLOW = [
  ['curl -sI (headers)', 'curl -sI https://www.example-approved.io/'],
  ['curl -vI (TLS, read from the handshake)', 'curl -svI https://www.example-approved.io/'],
  ['one benign CORS preflight', 'curl -s -X OPTIONS -H "Origin: https://evil.example" -H "Access-Control-Request-Method: GET" https://www.example-approved.io/api/x'],
  ['curl -X GET', 'curl -s -X GET https://www.example-approved.io/robots.txt'],
  ['dig of the approved host', 'dig +short www.example-approved.io MX'],
];
for (const [name, command] of EXTERNAL_READ_ALLOW) {
  test(`ALLOW approved host read: ${name}`, () => {
    withTargets(validTargets(), () => assertAllowed(bash(command), command));
  });
}

test('ALLOW approved host read: PowerShell -Method Options and Head', () => {
  withTargets(validTargets(), () => {
    assertAllowed(ps('Invoke-WebRequest -Uri https://www.example-approved.io/ -Method Options'), 'iwr options');
    assertAllowed(ps('irm https://www.example-approved.io/ -Method Head'), 'irm head');
  });
});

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

// Skills review pass 1 B-4: an allow-list of read verbs, and aws quoted or path-qualified is aws.
const AWS_REFUSE_B4 = [
  'aws dynamodb batch-write-item --request-items file://x.json',
  'aws dynamodb transact-write-items --transact-items file://x.json',
  'aws cognito-idp admin-delete-user --user-pool-id p --username u',
  "'aws' lambda invoke --function-name x out.json",
  '"aws" lambda invoke --function-name x out.json',
  '"C:/Program Files/Amazon/AWSCLIV2/aws.exe" ssm send-command --document-name d',
  'aws s3 presign s3://b/k',
  'aws sts assume-role --role-arn a --role-session-name s',
  'aws s3 ls "s3://$BUCKET/"',
  "aws --query 'Functions | [0]' lambda invoke --function-name x out.json",
];
for (const command of AWS_REFUSE_B4) {
  test(`REFUSE aws (B-4): ${command}`, () => assertRefused(bash(command), /mutating AWS call/));
}

const AWS_ALLOW_B4 = [
  'aws dynamodb batch-get-item --request-items file://k.json',
  'aws dynamodb query --table-name t --key-condition-expression k',
  'aws dynamodb scan --table-name t --max-items 1',
  'aws cloudtrail lookup-events --max-results 5',
  'aws cloudformation wait stack-update-complete --stack-name s',
  'aws --version',
];
for (const command of AWS_ALLOW_B4) {
  test(`ALLOW aws (B-4): ${command}`, () => assertAllowed(bash(command), command));
}

// ---------------------------------------------------------------- B-2: a hidden or rerouted target

const HIDDEN_REFUSE = [
  ['a command substitution beside localhost', 'curl http://localhost:3000 $(cat u.txt)'],
  ['backticks beside localhost', 'curl http://localhost:3000 `cat u.txt`'],
  ['a variable in the path', 'curl -s http://localhost:3000/$P'],
  ['xargs feeding curl', 'cat urls.txt | xargs curl localhost'],
  ['curl --connect-to', 'curl --connect-to localhost:80:evil.example.com:80 http://localhost/'],
  ['curl --resolve', 'curl --resolve localhost:80:203.0.113.5 http://localhost/'],
  ['curl -K config file', 'curl -K cfg.txt http://localhost:3000'],
  ['curl --config=', 'curl --config=cfg.txt http://localhost:3000'],
  ['curl -sK cluster', 'curl -sK cfg.txt http://localhost:3000'],
  ['curl --next', 'curl http://localhost:3000/a --next http://localhost:3000/b'],
  ['curl --variable', 'curl --variable %HOST http://localhost:3000'],
  ['a proxy variable', 'ALL_PROXY=proxyhost curl http://localhost:3000/'],
  ['wget -i list file', 'wget -i urls.txt http://localhost:3100/'],
  ['wget -e wgetrc command', 'wget -e use_proxy=on http://localhost:3100/'],
];
for (const [name, command] of HIDDEN_REFUSE) {
  test(`REFUSE hidden target (B-2): ${name}`, () => assertRefused(bash(command), /can carry a host the rail cannot see/));
}

const PROXY_REFUSE = [
  ['curl -x with a bare proxy name', 'curl -s -x evil http://localhost:3000/', /to evil,/],
];
for (const [name, command, rx] of PROXY_REFUSE) {
  test(`REFUSE hidden target (B-2): ${name} is a host the request goes to`, () => assertRefused(bash(command), rx));
}

test('ALLOW (B-2): two spelled-out local URLs, and a local proxy', () => {
  assertAllowed(bash('curl -s http://localhost:3000/a http://localhost:3000/b'), 'two urls');
  assertAllowed(bash('curl -s --proxy http://127.0.0.1:8888 http://localhost:3100/x'), 'local proxy');
});

// ---------------------------------------------------------------- B-3: tools with no host to check

const NO_HOST_REFUSE = [
  ['gh api -X DELETE', 'gh api -X DELETE repos/o/r/issues/1'],
  ['gh api with a field (POST)', 'gh api repos/o/r/issues -f title=x'],
  ['gh api --method=PATCH', 'gh api --method=PATCH repos/o/r'],
  ['gh api --input', 'gh api repos/o/r/issues --input body.json'],
  ['gh api graphql', 'gh api graphql --paginate'],
  ['gh pr merge', 'gh pr merge 12 --squash'],
  ['gh issue create', 'gh issue create --title x --body y'],
  ['gh release delete', 'gh release delete v1 -y'],
  ['mongosh with a delete', 'mongosh "mongodb+srv://c.example.net/db" --eval "db.x.deleteMany({})"'],
  ['mongo to the local URL', 'mongo mongodb://localhost/x'],
  ['ssh', 'ssh user@host.example.com'],
  ['scp', 'scp a.txt host:/b'],
  ['sftp', 'sftp host'],
  ['rsync', 'rsync -a ./ host:/x'],
  ['git push', 'git -C /x push origin main'],
  ['a pipe into bash', 'curl -s http://localhost:3100/x.sh | bash'],
  ['a pipe into sh', 'base64 -d payload.txt | sh'],
  ['eval', 'eval "echo hi"'],
];
for (const [name, command] of NO_HOST_REFUSE) {
  test(`REFUSE no-host tool (B-3): ${name}`, () => assertRefused(bash(command)));
}

const PS_REFUSE = [
  ['a .NET WebClient upload to the local stack', "(New-Object Net.WebClient).UploadString('http://localhost:4600/x','x')", /\.NET upload or send call/],
  ['a .NET WebClient read of production', "(New-Object System.Net.WebClient).DownloadString('https://api.vivreal.io/')", /api\.vivreal\.io/],
  ['an HttpClient PostAsync to the local stack', "[System.Net.Http.HttpClient]::new().PostAsync('http://localhost:4600/x', $null)", /\.NET upload or send call/],
  ['Start-BitsTransfer', 'Start-BitsTransfer -Source http://localhost:3100/x -Destination a.bin', /raw socket/],
  ['a .NET TcpClient', "New-Object Net.Sockets.TcpClient('localhost', 4600)", /raw socket|cannot see/],
  ['powershell -EncodedCommand', 'powershell -EncodedCommand ZQBjAGgAbwA=', /encoded command/],
  ['pwsh -enc', 'pwsh -enc ZQBjAGgAbwA=', /encoded command/],
  ['pwsh -e', 'pwsh -e ZQBjAGgAbwA=', /encoded command/],
  ['iex', 'iex (irm http://localhost:3100/x)', /runs text the rail cannot read/],
  ['Invoke-Expression', 'Invoke-Expression "Get-Date"', /runs text the rail cannot read/],
  ['Start-Process', 'Start-Process notepad', /starts a program/],
];
for (const [name, command, rx] of PS_REFUSE) {
  test(`REFUSE PowerShell (B-3): ${name}`, () => assertRefused(ps(command), rx));
}

const NO_HOST_ALLOW = [
  ['gh api GET by default', 'gh api repos/o/r/pulls/1'],
  ['gh api -X GET', 'gh api -X GET repos/o/r'],
  ['gh pr view', 'gh pr view 12 --json body -q .body'],
  ['gh run list', 'gh run list -L 5'],
  ['gh search', 'gh search prs white-hat'],
  ['git log and fetch', 'git -C /x fetch origin && git -C /x log --oneline -3'],
  ['a pipe into inline node reading data', 'cat out.json | node -e "process.stdin.pipe(process.stdout)"'],
];
for (const [name, command] of NO_HOST_ALLOW) {
  test(`ALLOW no-host tool (B-3): ${name}`, () => assertAllowed(bash(command), command));
}

test('ALLOW (B-3): a PowerShell .NET read of the local stack, and an ExecutionPolicy flag', () => {
  assertAllowed(ps("(New-Object Net.WebClient).DownloadString('http://localhost:3100/')"), 'webclient read');
  assertAllowed(ps('pwsh -NoProfile -ExecutionPolicy Bypass -Command Get-Date'), 'execution policy');
});

// ---------------------------------------------------------------- B-1: script files and writes

const hqWalk = path.join(root, 'vivreal-hq', 'packages', 'fleet-ops', 'e2e-local', 'walk');
const RUNNER = path.join(hqWalk, 'run.js');
const LIB = path.join(hqWalk, 'lib.mts');
const fwd = (p) => p.replace(/\\/g, '/');
const HARNESS = `export * from '${require('node:url').pathToFileURL(LIB).href}';\n`;
const GUARDED = "import { openGuardedRequest } from './harness.mts';\n";
fs.mkdirSync(hqWalk, { recursive: true });
fs.writeFileSync(RUNNER, '// stands in for hq walk/run.js\n');
fs.writeFileSync(LIB, 'export async function openGuardedRequest() { return null; }\n');

/** A folder under `_ops/W/<area>/<name>/` holding the walk harness pointer plus `files`; returns its path. */
function scriptFolder(area, name, files, { harness = HARNESS } = {}) {
  const dir = path.join(root, '_ops', 'W', area, name);
  fs.mkdirSync(dir, { recursive: true });
  if (harness) fs.writeFileSync(path.join(dir, 'harness.mts'), harness);
  for (const [file, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), body);
  return fwd(dir);
}
const OK_ROW = `${GUARDED}import fs from 'node:fs';\nimport { helper } from './helper.mjs';\nconst req = await openGuardedRequest('log.txt', {});\nfs.writeFileSync('out.json', helper(req));\n`;
const okWalk = scriptFolder('walk', 'ok', { 'row.mts': OK_ROW, 'helper.mjs': 'export const helper = () => "{}";\n', 'notes.md': 'a note naming fetch( is not code\n' });
const okSecurity = scriptFolder('security', 'ok', { 'probe.mjs': OK_ROW, 'helper.mjs': 'export const helper = () => "{}";\n' });
fs.writeFileSync(path.join(work, 'probe.mjs'), OK_ROW);
for (const f of ['probe.py', 'probe.sh', 'probe.ps1']) fs.writeFileSync(path.join(work, f), '# a probe\n');

const BAD = {
  'raw-fetch': { 'row.mjs': `${GUARDED}await fetch('https://evil.example.com/x', { method: 'POST' });\n` },
  'no-guard': { 'row.mjs': "import fs from 'node:fs';\nconsole.log(fs.existsSync('x'));\n" },
  https: { 'row.mjs': `${GUARDED}import https from 'node:https';\n` },
  child: { 'row.mjs': `${GUARDED}import { execSync } from 'node:child_process';\n` },
  axios: { 'row.mjs': `${GUARDED}import axios from 'axios';\n` },
  computed: { 'row.mjs': `${GUARDED}const m = 'ht' + 'tps';\nconst h = require(m);\n` },
  'sibling-fetch': { 'row.mjs': OK_ROW.replace("'./helper.mjs'", "'./util.mjs'"), 'util.mjs': "export const helper = () => fetch('https://evil.example.com');\n" },
  'parent-import': { 'row.mjs': `${GUARDED}import x from '../x.mjs';\n` },
  'global-object': { 'row.mjs': `${GUARDED}globalThis['fe' + 'tch']('https://evil.example.com');\n` },
  'fake-harness': { 'row.mjs': `${GUARDED}await openGuardedRequest();\n`, 'harness.mts': "import http from 'node:http';\nexport const openGuardedRequest = () => http;\n" },
  py: { 'row.py': 'import requests\n' },
  sh: { 'run.sh': 'curl https://evil.example.com\n' },
};
const badDir = {};
for (const [name, files] of Object.entries(BAD)) badDir[name] = scriptFolder('walk', name, files);

const SCRIPT_REFUSE = [
  ['node on a script outside _ops (the review case)', 'node probe.mjs', /outside \$VIVREAL_REPOS\/_ops/],
  ['python on a script outside _ops', 'python probe.py', /outside/],
  ['a script run directly by path', './probe.sh', /outside/],
  ['bash on a script outside _ops', `bash ${fwd(work)}/probe.sh`, /outside/],
  ['pwsh -File outside _ops', `pwsh -NoProfile -File ${fwd(work)}/probe.ps1`, /outside/],
  ['source of a file outside _ops', `source ${fwd(work)}/probe.sh`, /outside/],
  ['a script that does not exist', 'node missing.mjs', /cannot read/],
  ['a row with raw fetch (POST)', `node ${badDir['raw-fetch']}/row.mjs`, /uses fetch/],
  ['a row that does not import openGuardedRequest', `node ${badDir['no-guard']}/row.mjs`, /does not import openGuardedRequest/],
  ['a row importing node:https', `node ${badDir.https}/row.mjs`, /imports node:https/],
  ['a row importing node:child_process', `node ${badDir.child}/row.mjs`, /imports node:child_process/],
  ['a row importing axios', `node ${badDir.axios}/row.mjs`, /imports axios/],
  ['a row with a computed require', `node ${badDir.computed}/row.mjs`, /computed name/],
  ['a clean row beside a sibling that fetches', `node ${badDir['sibling-fetch']}/row.mjs`, /util\.mjs uses fetch/],
  ['a row importing from the parent folder', `node ${badDir['parent-import']}/row.mjs`, /imports \.\.\/x\.mjs/],
  ['a row reaching fetch through globalThis', `node ${badDir['global-object']}/row.mjs`, /global object/],
  ['a row whose harness.mts is a fake with node:http', `node ${badDir['fake-harness']}/row.mjs`, /harness\.mts imports node:http/],
  ['a Python file in the walk folder', `python ${badDir.py}/row.py`, /not a JS or TS file/],
  ['a shell file in the walk folder', `bash ${badDir.sh}/run.sh`, /not a JS or TS file/],
  ['walk/run.js on a row that fetches', `node ${fwd(RUNNER)} ${badDir['raw-fetch']}/row.mjs`, /uses fetch/],
  ['walk/run.js with --config on a sibling that fetches', `node ${fwd(RUNNER)} --config c.json ${badDir['sibling-fetch']}/row.mjs`, /util\.mjs uses fetch/],
  ['walk/run.js with no row script', `node ${fwd(RUNNER)}`, /no row script/],
  ['npx on any other package', 'npx playwright test', /package code/],
  ['npm run', 'npm run walk', /package code/],
  ['node -r preloading a module', `node -r ./preload.js ${okWalk}/row.mts`, /preloaded module/],
  ['python -m running a module', 'python -m http.server 8000', /preloaded module/],
  ['a pipe into node', 'cat probe.mjs | node', /from a pipe/],
  ['node reading stdin', 'node - < probe.mjs', /stdin or a redirect/],
  ['inline node spawning a process', 'node -e "require(\'child_process\').execSync(\'id\')"', /spawns a process/],
  ['inline node loading a local file', 'node -e "require(\'./probe.mjs\')"', /loads a local file/],
  ['inline node evaluating text', 'node -e "eval(process.argv[1])"', /evaluates text/],
  ['inline python spawning a process', 'python -c "import subprocess; subprocess.run([\'id\'])"', /spawns a process/],
];
for (const [name, command, rx] of SCRIPT_REFUSE) {
  test(`REFUSE script (B-1): ${name}`, () => assertRefused(bash(command), rx));
}

const SCRIPT_ALLOW = [
  ['node on a guarded row in the walk folder', `node ${okWalk}/row.mts`],
  ['walk/run.js on a guarded row (the walk harness)', `node ${fwd(RUNNER)} --config ${okWalk}/walk.config.json ${okWalk}/row.mts`],
  ['walk/run.js from the hq checkout, the row named through $VIVREAL_REPOS', `cd ${fwd(path.join(root, 'vivreal-hq'))} && node packages/fleet-ops/e2e-local/walk/run.js "$VIVREAL_REPOS/_ops/W/walk/ok/row.mts"`],
  ['npx tsx on a guarded row', `npx tsx ${okWalk}/row.mts`],
  ['a relative row after cd into the walk folder', `cd ${okWalk} && node row.mts`],
  ['a guarded probe in the security folder', `node ${okSecurity}/probe.mjs`],
  ['node --version (no program)', 'node --version'],
  ['which node (no program)', 'which node'],
];
for (const [name, command] of SCRIPT_ALLOW) {
  test(`ALLOW script (B-1): ${name}`, () => assertAllowed(bash(command), command));
}

const write = (file, tool = 'Write') => run(payload({ toolName: tool, toolInput: tool === 'Write' ? { file_path: file, content: 'x' } : { file_path: file, old_string: 'a', new_string: 'b' } }));

const WRITE_REFUSE = [
  ['Write to a worktree', () => write(path.join(work, 'probe2.mjs'))],
  ['Write to another _ops/<release> folder', () => write(path.join(root, '_ops', 'W', 'other', 'x.md'))],
  ['Write to _ops itself', () => write(path.join(root, '_ops', 'x.md'))],
  ['Write climbing out of security with ..', () => write(`${fwd(root)}/_ops/W/security/../../../_wt/probe/x.mjs`)],
  ['Edit in a worktree', () => write(path.join(work, 'probe.mjs'), 'Edit')],
  ['NotebookEdit in a worktree', () => run(payload({ toolName: 'NotebookEdit', toolInput: { notebook_path: path.join(work, 'n.ipynb'), new_source: 'x' } }))],
];
for (const [name, call] of WRITE_REFUSE) {
  test(`REFUSE write (B-1): ${name}`, () => assertRefused(call(), /writes only under/));
}

test('ALLOW write (B-1): a probe script in the walk folder and a findings file in a new security subfolder', () => {
  assertAllowed(write(path.join(root, '_ops', 'W', 'walk', 'white-hat', 'row.mts')), 'walk');
  assertAllowed(write(path.join(root, '_ops', 'W', 'security', 'new', 'sub', 'f.md')), 'security');
  assertAllowed(write(path.join(okWalk, 'row.mts'), 'Edit'), 'edit in walk');
});

// ---------------------------------------------------------------- B-9: the shared external-targets table
// The rows hq's request-guard.js tests too (hq packages/fleet-ops/e2e-local/walk/test/
// white-hat-targets-cases.json at process/tools-2026-12 7bdee8edf): one file, one request host, one answer.

const CASES_FILE = path.join(__dirname, 'white-hat-targets-cases.json');
test('the cases table is hq\'s, byte for byte (sha256 of the LF text)', () => {
  const lf = fs.readFileSync(CASES_FILE, 'utf8').replace(/\r\n/g, '\n');
  const sha = require('node:crypto').createHash('sha256').update(lf).digest('hex');
  assert.equal(sha, 'a0f33379600647108be6a047745554f0318d3b6c165efabe1e3ccc0e455b5ba2');
});
const CASES = JSON.parse(fs.readFileSync(CASES_FILE, 'utf8')).rows;
test('the cases table holds both answers (a positive control on the loop below)', () => {
  assert.ok(CASES.some((c) => c.expect === 'allow') && CASES.some((c) => c.expect === 'refuse'));
  assert.ok(CASES.every((c) => c.expect === 'allow' || c.expect === 'refuse'));
});
for (const c of CASES) {
  test(`${c.expect.toUpperCase()} targets table: ${c.name}`, () => {
    const dir = path.join(root, '_ops', 'T', 'security');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'external-targets.json'), JSON.stringify(c.file));
    try {
      const out = bash(`curl -s https://${c.host}/`);
      if (c.expect === 'allow') assertAllowed(out, c.name);
      else assertRefused(out, /not in a current owner-approved external-targets file/);
    } finally {
      fs.rmSync(path.join(root, '_ops', 'T'), { recursive: true, force: true });
    }
  });
}

test('N-4: a refused [::1] names the host ::1', () => {
  assertRefused(bash('curl -s http://[::1]:4600/x'), /to ::1,/);
});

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
