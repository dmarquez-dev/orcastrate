// Spec-phase capture behind tests/fixtures/protocol/08-slash-commands.ndjson.
// Mirrors probe/capture-compact.mjs (streaming input, one session held open over
// several prompts, redaction copied from probe/run-probe.ts). The prompts are a
// trivial prompt, local slash commands that may bypass the model loop, one
// command the CLI does not offer, and one invocation of a throwaway project
// skill. pathToClaudeCodeExecutable is left unset, so the SDK runs the CLI it
// bundles (2.1.235) - the binary the app itself drives.
//
// /usage is deliberately not among the prompts: its output is the account's own
// usage profile (time zone, request counts, most-used skills), which has no
// place in a committed fixture.
//
// The skill is written into <scratchDir>/cwd/.claude/skills/ before the session
// starts, so settingSources is ['project'] where capture-compact.mjs sets [].
//
// usage: node capture-slash.mjs <repoRoot> <scratchDir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [repoRoot, scratch] = process.argv.slice(2);
if (!repoRoot || !scratch) throw new Error('usage: node capture-slash.mjs <repoRoot> <scratchDir>');

const sdkUrl = pathToFileURL(path.join(repoRoot, 'node_modules', '@anthropic-ai', 'claude-agent-sdk', 'sdk.mjs')).href;
const { query } = await import(sdkUrl);

const PROBE_CWD = path.join(scratch, 'cwd');
const SKILL_NAME = 'capture-echo';
const SKILL_DIR = path.join(PROBE_CWD, '.claude', 'skills', SKILL_NAME);
mkdirSync(SKILL_DIR, { recursive: true });
writeFileSync(
  path.join(SKILL_DIR, 'SKILL.md'),
  [
    '---',
    `name: ${SKILL_NAME}`,
    'description: Throwaway skill for a protocol capture. Replies with one fixed word.',
    '---',
    '',
    'Reply with exactly the one word: echoed',
    '',
  ].join('\n'),
  'utf8',
);

const PROMPTS = [
  'In two short sentences, say what a lighthouse is for.',
  '/context',
  '/model',
  '/effort',
  '/theme',
  `/${SKILL_NAME}`,
  'Reply with exactly the one word: done',
];

// ---- redaction, copied from probe/run-probe.ts -----------------------------
const HOME = homedir();
const SEP = String.fromCharCode(92);
function pathRe(p) {
  const body = p
    .replace(/[.*+?^${}()|[\]\\/]/g, (c) => (c === SEP || c === '/' ? '[\\\\/]+' : SEP + c))
    .replace(/(\[\\\\\/\]\+)+/g, '[\\\\/]+');
  return new RegExp(body, 'gi');
}
function mangledRe(p) {
  return new RegExp(p.replace(/[\\/:]/g, '-').replace(/[.*+?^${}()|[\]]/g, '\\$&'), 'gi');
}
const PATH_SUBS = [
  [pathRe(PROBE_CWD), '<CWD>'],
  [pathRe(scratch), '<CWD>'],
  [pathRe(repoRoot), '<CWD>'],
  [pathRe(HOME), '<HOME>'],
  [mangledRe(PROBE_CWD), '<CWD>'],
  [mangledRe(scratch), '<CWD>'],
  [mangledRe(repoRoot), '<CWD>'],
  [mangledRe(HOME), '<HOME>'],
];
const SECRET_VALUE_RES = [
  /sk-ant-[A-Za-z0-9_-]{8,}/g,
  /sk-[A-Za-z0-9]{24,}/g,
  /gh[pousr]_[A-Za-z0-9]{16,}/g,
  /xox[abposr]-[A-Za-z0-9-]{10,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/g,
  /\bey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
];
const SECRET_KEY_RE =
  /^(api[_-]?key|apikey|auth[_-]?token|access[_-]?token|refresh[_-]?token|id[_-]?token|oauth[_-]?token|bearer|secret|password|passwd|credential|credentials|authorization|cookie|set-cookie)$/i;
function redactString(s) {
  let out = s;
  for (const [re, rep] of PATH_SUBS) out = out.replace(re, rep);
  for (const re of SECRET_VALUE_RES) out = out.replace(re, '<REDACTED>');
  return out;
}
function redact(value) {
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) {
      const v = value[key];
      out[key] = SECRET_KEY_RE.test(key) && typeof v === 'string' ? '<REDACTED>' : redact(v);
    }
    return out;
  }
  return value;
}

// ---- capture ---------------------------------------------------------------
const messages = [];
let resultsSeen = 0;
let wake = () => {};
function waitForResult(n) {
  return new Promise((resolve) => {
    const check = () => (resultsSeen >= n ? resolve() : (wake = check));
    check();
  });
}

async function* input() {
  for (let i = 0; i < PROMPTS.length; i++) {
    yield { type: 'user', message: { role: 'user', content: PROMPTS[i] }, parent_tool_use_id: null, session_id: '' };
    await waitForResult(i + 1);
  }
}

const options = {
  cwd: PROBE_CWD,
  forwardSubagentText: true,
  permissionMode: 'bypassPermissions',
  maxTurns: 8,
  model: 'sonnet',
  settingSources: ['project'],
};

const q = query({ prompt: input(), options });
const timer = setTimeout(() => {
  console.error('timeout: interrupting');
  void q.interrupt().catch(() => {});
}, 420_000);

let error = null;
try {
  for await (const m of q) {
    messages.push(m);
    if (m.type === 'result') {
      resultsSeen += 1;
      wake();
      if (resultsSeen >= PROMPTS.length) break;
    }
  }
} catch (e) {
  error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
} finally {
  clearTimeout(timer);
}

writeFileSync(path.join(scratch, 'raw-unredacted.json'), JSON.stringify({ error, messages }), 'utf8');
const lines = messages.map((m) => JSON.stringify(redact(m)));
writeFileSync(path.join(scratch, '08-slash-commands.ndjson'), lines.join('\n') + '\n', 'utf8');
console.log(`messages=${messages.length} results=${resultsSeen} error=${error}`);
process.exit(0);
