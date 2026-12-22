# `probe/session-load/` — THROWAWAY

Like everything else under `probe/` (see `probe/README.md`), this directory is
**not part of the application**. Nothing under `src/` or `tests/` imports it,
it is not built, and no test runs it. Deleting it does not affect the build,
the tests, or the app. It exists to measure how the app's shipped main-process
pipeline copes with real Claude Code session transcripts, and is left
unmaintained afterwards: what is durable is the evidence and findings it fed,
not this code.

## What it does

`harness/cli.mjs` replays on-disk `.jsonl` session transcripts through the
app's own code, without running a live session. Each top-level transcript
becomes one Pod in its own SQLite database, driven exactly as the app
assembles it: `openEventStore` from `src/main/store`, `PodManager` from
`src/main/pod-manager` (with its `ROUTING_MODE` and `createPushes`), and a
`PodRunner` built by `createPodRunnerWith` from `src/main/pod` over a harness
bridge. That bridge is the only thing the harness supplies: it takes the place
of the shipped SDK bridge (`src/main/pod/sdk-bridge.ts`), its stream yields
the converted transcript lines, and it calls no Agent SDK function, so the
SDK's `query` is never invoked. So routing, lane rows and event storage all
happen in the shipped code, and the harness copies none of it.

Loading that shipped pipeline still loads the Agent SDK package, and with it
Node's network and child-process modules: `src/main/pod` imports the shipped
SDK bridge, which imports the Agent SDK package, whatever the harness's own
imports are. The harness calls none of them. No SDK function is called, no
prompt is sent and no token is spent. No child process is started, and the
`node --permission` form under Commands below enforces that.

Transcripts and meta files are opened read-only, and every file the harness
writes is under its `--out` directory. The permission form enforces that only
for writes made from JavaScript. `--allow-addons` lets better-sqlite3's native
code run, and Node's permission model does not restrict that code, so the
SQLite databases it writes are kept under `--out` by the harness's own code:
`harness/replay.ts` opens each database at `<out>/db/<label>/`, and SQLite
keeps its side files beside it.

`cli.mjs` is plain JavaScript. It registers synchronous `node:module` hooks
that resolve the extensionless relative imports `src/` uses to their `.ts`
files, then imports `harness/main.ts`, which Node (24 or later) runs with its
built-in type stripping. There is no tsx, bundler or test runner involved. The
`.ts` files here are typechecked by `npm run typecheck` (`tsconfig.node.json`
includes `probe/**/*`), and vitest never picks them up.

## Commands

`<W>` is the repository root. `<config>` and `<out>` are explained below.

```sh
# Replay a corpus. --label repeats; --limit n replays each label's first n sessions.
node <W>/probe/session-load/harness/cli.mjs replay --config <config> --out <out> [--label <A-F>]... [--limit <n>]

# Replay the synthetic fixture and compare it with fixed expected values.
node <W>/probe/session-load/harness/cli.mjs selfcheck --out <out>

# Count UUID-shaped strings and denylist entries in files or directories.
node <W>/probe/session-load/harness/cli.mjs leak-scan --config <config> <file-or-dir>...
```

Every subcommand also runs under Node's permission model, which is how the
claim that it starts no child process and makes no JavaScript write outside
`<out>` is checked (the SQLite databases are written by native code the model
does not restrict; see above):

```sh
node --permission '--allow-fs-read=*' --allow-fs-write=<out> --allow-addons <W>/probe/session-load/harness/cli.mjs selfcheck --out <out>
```

Exit codes: `0` success; `1` the check failed (a `selfcheck` mismatch or a
`leak-scan` hit); `2` usage error (unknown subcommand or option, a missing
option, or a config that fails validation; nothing is read from the corpus and
nothing is written); `3` an unexpected failure of the run as a whole. A failure
confined to one session is not a failed run: the session's record carries the
error's class and the run goes on.

`replay` prints one line per session, `<key> events=<n> calf=<n> malformed=<n>
ms=<n>`, then a summary line. Sessions are named by key only: `A#1` is label
A's largest top-level transcript, `A#2` the next, and so on. Output never names
a path, a session id or any transcript text. `selfcheck` prints
`<measure> expected=<v> observed=<v> ok|MISMATCH` per measure. `leak-scan`
prints `<file> uuid=<n> denylist=<n>` for each file with a hit, then
`files=<n> hits=<n>`, and never the matched text.

## Where the corpus config and the output live

**Both live outside the repository, and neither is ever committed.**

- The **corpus config** maps labels `A` to `F` to transcript folders and holds
  the `denylist` that `leak-scan` searches for. Its values are private (folder
  paths, project names), so it is kept in a private folder outside every
  repository, and its path is passed on the command line only. It must never
  be written into a committed file.
- The **output directory** (`--out`) holds `run.json`, `sessions.jsonl` and one
  database per session under `db/<label>/`. These name transcript paths and
  session ids and the databases hold transcript text, so `--out` must also be
  outside the repository: a scratch directory, or the same private folder.

The only config in this repository is the synthetic
`fixtures/corpus-config.json`, which points label `A` at the fixture folder
beside it.

## How subagent transcripts are fed

On disk, a subagent's transcript is a separate file in
`<name>/subagents/` beside its parent `<name>.jsonl`, with an optional
`.meta.json` sibling. In the live app the SDK interleaves subagent messages
into the parent's stream, tagged with `parent_tool_use_id`. The harness
rebuilds that one stream by a **timestamp merge**: every file keeps its own
line order, the next line always comes from the file whose next line has the
earliest `timestamp` (ties go to the parent, then to subagent files by name),
and every subagent line is tagged with the `toolUseId` its `.meta.json`
names. A subagent whose meta file is missing or names no `toolUseId` is still
fed, untagged, and counted as unlinked.

What that means for every Calf-lane figure the harness reports:

1. **A Calf lane comes from the dispatch, not from the subagent file.** The
   router opens one when it sees the parent's `Agent` (or `Task`) tool_use
   block. So the count of Calf lanes is the count of dispatches the router
   turned into lanes, and it stops growing past the router's depth cap of two
   levels.
2. **The meta file's `toolUseId` is the only link.** A subagent's messages
   land in its Calf lane only when that id matches a lane the router knows;
   otherwise they land on the Matriarch, which then looks bigger and the Calf
   smaller than they really were.
3. **No Calf lane is ever closed.** Transcripts on disk carry no `result`
   message and no `system/task_*` messages, and the harness invents none, so
   every replayed Calf stays `running` and the end of a turn never fires.
   Lane closure is simply not measured here.
4. **The merge models the app, not the terminal session.** Sessions run from a
   terminal mostly sent their agents to the background; the app forces
   foreground dispatch. The merged stream is what the app would have carried
   with its foreground interleaving, not what the terminal's own stream
   carried.

## Conversion, in short

One on-disk line becomes at most one stream item. `assistant` and `user` lines
are rewrapped in the SDK message envelope (a `user` line flagged `isMeta` or
`isCompactSummary` is fed as synthetic and counted). `system` lines are fed
with every key unchanged; their subtype is not renamed to its live-stream
name. A line that is not valid JSON becomes the `malformed` item the app's own
`parseStreamLine` produces. Every other line type (`queue-operation`,
`attachment` and the rest) has no SDK counterpart, is not fed, and is counted
per type. No message is synthesized.

## The fixture and the self-check

`fixtures/A/fixture-session.jsonl` and its one subagent file are synthetic:
written for this harness, with ids that are neither real nor UUID-shaped. In
order, the top-level file holds a `queue-operation` line, a `user` line whose
text carries `SESSION-LOAD-FIXTURE-SENTINEL`, a `user` line flagged `isMeta`,
an `assistant` thinking block, an `assistant` `Agent` dispatch
(`toolu_fixture_agent`), an `attachment` line, the dispatch's `tool_result`, a
`system`/`turn_duration` line and a final line of truncated JSON. The subagent
file holds one `user` and one `assistant` text line, timestamped between the
dispatch and the attachment, and its meta file names `toolu_fixture_agent`.

`selfcheck` replays that fixture and asserts the values measured by driving
the shipped pipeline over it, ten events stored among them, three of them in
the one Calf lane. The sentinel lets a reviewer check that transcript text
reaches the database (it is in the `.db` file) and never the console (it is in
no output line).
