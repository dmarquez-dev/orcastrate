# Contract: the harness command line and its output directory

Boundary between: T1 (implements), T2 (calls `replay`, reads the output directory), T4 and the orchestrator (call `leak-scan`), and every reviewer (calls `selfcheck`, `replay --limit`, `leak-scan`).

## Entry point

```
node <W>/probe/session-load/harness/cli.mjs <subcommand> [options]
```

`<W>` is the worktree root in `C:/...` form. `cli.mjs` is plain JavaScript: it registers a module resolve hook (`node:module` `registerHooks`) that resolves an extensionless relative import from a `.ts` file to `<specifier>.ts` or `<specifier>/index.ts`, then dynamically imports the TypeScript entry. Node ≥ 23.6 strips the types (`probe/README.md`). No `tsx`, `vite-node`, bundler or vitest is involved, and no file is generated outside the output directory. Every `.ts` file under `probe/session-load/` is inside `tsconfig.node.json`'s `include` (`probe/**/*`) and passes `npm run typecheck`; none is matched by `vitest.config.ts`'s `include`.

The same command must also run under Node's permission model:

```
node --permission '--allow-fs-read=*' --allow-fs-write=<out> --allow-addons <W>/probe/session-load/harness/cli.mjs <subcommand> ...
```

with no `--allow-child-process` and no `--allow-worker`. Node v24 has no network permission flag, so the model cannot block a socket; it does block every JavaScript file write outside `<out>` and every child process, which is what rules out spawning the CLI.

## Exit codes (all subcommands)

- `0` — success.
- `1` — the subcommand ran and its check failed (`selfcheck` mismatch, `leak-scan` hit).
- `2` — usage error: unknown subcommand or option, a missing required option, or a config that fails `corpus-config.md`'s validation. Nothing is read from the corpus and nothing is written.
- any other non-zero — an unexpected failure of the run as a whole. A failure confined to one session is **not** this: it is recorded in that session's `error` and the run continues (`replay-semantics.md` §5).

## `replay`

```
replay --config <path> --out <dir> [--label <A-F>]... [--limit <n>]
```

- `--config` (required): a corpus config (`corpus-config.md`).
- `--out` (required): the output directory; created if absent. Every file the harness writes is under it.
- `--label` (repeatable): replay only these labels; each must be a key of the config. Default: every label in the config.
- `--limit <n>` (positive integer): replay only the first `n` sessions of each label in **session-key order** (below). Default: all.

**Session key.** Within a label, top-level transcripts are ranked by byte size descending, ties broken by file name ascending; the session ranked `n` (1-based) has key `<label>#<n>` (e.g. `A#1` is label A's largest transcript). Keys are assigned over **every** top-level transcript the label holds at run start, before `--limit` is applied, so `--limit 1` replays exactly the `#1` sessions.

stdout: one line per session, `<key> events=<eventsStored> calf=<calfLanesOpened> malformed=<n> ms=<replayMs>`, then one summary line. stdout and stderr name sessions by key only; they never print a file path under a corpus folder, a session id, or any transcript text.

Output directory layout (private: it may name paths and session ids; it is never committed):

- `<out>/run.json` — one object:
  `{ configPath, labels: string[], limit: number | null, startedAt, finishedAt, node: process.version, platform, arch, cpuModel, cpuCount, totalMemBytes, transcriptsFound: Record<label, number>, transcriptsReplayed: Record<label, number>, subagentFilesFound: Record<label, number>, subagentFilesAttached: Record<label, number>, sessionErrors: Record<label, number> }`.
  `transcriptsFound` counts top-level `*.jsonl` at run start (before `--limit`); `subagentFilesFound` counts every `*/subagents/*.jsonl` in the folder at run start, attached or not; `subagentFilesAttached` counts those belonging to a replayed session.
- `<out>/sessions.jsonl` — one line per replayed session, in label order then key order: a `SessionRecord` (`session-record.md`).
- `<out>/db/<label>/<top-level file basename>.db` — that session's database (with its `-wal` / `-shm` siblings, if SQLite leaves any).

## `selfcheck`

```
selfcheck --out <dir>
```

Runs `replay` on the synthetic fixture config `probe/session-load/fixtures/corpus-config.json` into `<dir>`, compares the one fixture session's `SessionRecord` with the expected values T1's acceptance criteria fix, prints one line per measure — `<measure> expected=<v> observed=<v> ok|MISMATCH` — and exits `0` when every measure matches, `1` otherwise. Its fixture holds synthetic text only.

## `leak-scan`

```
leak-scan --config <path> <file-or-dir>...
```

Scans each file (directories recursively, every regular file) for:

- `uuid` — any match of `/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i`;
- `denylist` — any `denylist` entry of the config, case-insensitive substring.

The scanner has no other built-in term: path markers and project names come from the private config, so no committed file has to spell them.

stdout: for each file with at least one hit, `<file> uuid=<n> denylist=<n>`, then `files=<scanned> hits=<total>`. It never prints the matched text or which denylist entry matched. Exit `1` if `hits > 0`, else `0`.
