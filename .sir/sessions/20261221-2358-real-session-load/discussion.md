# Real-session load: how Orcastrate would handle real Claude Code sessions

Find out how Orcastrate would handle the user's real Claude Code sessions, before they switch over to the app, by replaying real transcripts from six projects through the app's own router and event store offline, and write up what holds and what breaks. Defects and risks become backlog rows; no application code changes this session.

## Context

- The user asked for this at `/sir:sir-up` on 2026-12-21: analyze recent Claude Code sessions run from Windows terminals across six of their projects (named in the request; labelled A to F in this record) to gauge qualitatively how Orcastrate would handle them, and make sure the app handles real-world loads reasonably well before they start switching over. (Scrubbed at Gate 2, decision D2: the request's wording and the project names are in the private copy kept outside the repository.)
- The same request asked for automated downloadable builds on each merge to `main`. That is already tracked as `.sir/backlog.md` line 34 (written by 20261221-1908-pod-model-backend) and is the recommended next session, not this one.
- PR mode: preflight printed `gh` ok, no CLAUDE.md or auto-memory override lines.
- The GitHub repository `dmarquez-dev/orcastrate` is **public** (`gh repo view --json visibility` printed `PUBLIC`). This drives E1.
- Corpus, measured 2026-12-21 in this phase. Transcripts live in the user's Claude Code projects folder, one subfolder per project; the label-to-folder mapping is kept outside the repository (Gate 2, decision D1). Totals only, per E1:
  - Top-level `*.jsonl` (`find <dir> -maxdepth 1 -name '*.jsonl' | wc -l`, summed over the six folders): 483.
  - All `*.jsonl` including nested ones (`find <dir> -name '*.jsonl' | wc -l`, summed): 2321. Nested files sit at `<session-id>/subagents/*.jsonl` (subagent transcripts).
  - Folder size by `du -sm`, summed: 2566 MB (this counts every file in the folder, not only `.jsonl`).
  - Largest top-level transcript: 10,990,735 bytes, with 57 files under its `subagents/` folder. The next four by size: 10,213,768, 9,921,143, 9,287,320 and 8,164,531 bytes.
  - Each folder also has `--claude-worktrees-*` siblings (sessions started inside SIR worktrees). They are excluded by default.
- What the app has today, read in this phase:
  - `LaneRouter` in `src/main/lane/lane-router.ts` routes SDK messages; its `routeTranscript` (`:382`) is a private method for `assistant`/`user` messages in the live stream, not a reader of on-disk `.jsonl` files. There is no on-disk transcript reader in `src/main` today, so the harness must convert a transcript line to the SDK message shape itself.
  - The SQLite event store is `src/main/store/sqlite-event-store.ts`.
  - `src/renderer/src/transcript/` has no virtualization: the Grep tool for `virtual|windowing|react-window|react-virtuoso` over that folder found no files.
  - `probe/` is the existing home for throwaway scripts that are not part of the app (`probe/README.md`), with node ≥ 23.6 running `.ts` directly.
- Lessons this work should heed: lesson line 44 (list the SDK `SDKMessage` union's `type` values against `route`'s cases; `stream_event`, `prompt_suggestion`, `tool_use_summary` are unrouted at 406b362), line 23 (the harness has refused Writes of findings files; plan a copy-in), line 30–31 (run vitest in a worktree with `npm --prefix <worktree> test`), line 24 and sir-shell rule 9 (`MSYS_NO_PATHCONV=1` for `git show <ref>:<path>`).

## Decisions

- **Track: Standard** (Gate 1, user confirmed). The result is many separate claims, each needing a checkable record.
- **Branch:** `docs/real-session-load`, type `docs`.
- **E1 (ambiguous), answered at Gate 1: commit a findings doc with totals only, the six projects labelled A to F, and no transcript text.** Options as presented, in rank order:
  1. Commit a findings doc with totals only, projects labelled A to F, no transcript text — chosen. Rationale: readable by the user and future sessions, and nothing about the other projects' content is published. Evidence: repo (`gh repo view` visibility `PUBLIC`).
  2. Commit a findings doc that names the six projects, totals only — publishes project names and their session counts and sizes.
  3. Keep the findings outside the repo and commit only the backlog rows.
  Consequences for the spec: the committed doc and anything else committed (the probe script, backlog rows, any evidence file) must carry no transcript text, no file paths into the user's Claude Code projects folder, no session UUIDs and no project names; projects appear only as labels A–F. The mapping from label to project stays out of the repo. The per-project figures, names and transcript ids this section first held are now only in the private copy (Gate 2, D2). **Open for Gate 2:** `.sir/sessions/<id>/` is itself committed under PR mode, and this file names the projects beside their counts and sizes and cites session UUIDs, which is what E1's option 2 described as publishing. Nothing is committed until Gate 3, so the spec phase must put to the user at Gate 2 how the session record is scrubbed before the records commit (labels in place of names and UUIDs here, in `spec.md`, the reviews and the report) and where the label-to-folder mapping the harness needs is kept durably outside the commit. **Resolved at Gate 2:** D1, a private folder in the user's home directory outside every repository; D2, this record scrubbed before the freeze, with the unscrubbed original kept in that private folder.
- **Defaults the user let stand at Gate 1:**
  - No application code changes in this session; fixes go to the backlog.
  - Transcripts are opened read-only; nothing is written into the user's Claude Code projects folder; the scratch database lives in the session scratch directory.
  - Corpus is the six main transcript folders; `--claude-worktrees-*` folders are excluded.
  - Implementer and reviewer agents run on `opus`; `sir-git` on `haiku`.
  - Automated builds (backlog line 34) is the next session, not this one.
- **Work as understood (not a decomposition):** (1) a replay harness under `probe/` that converts transcript lines to SDK message shape and feeds the shipped `LaneRouter` and SQLite event store in a scratch database, spending no tokens; (2) run it over the corpus; (3) measure per session: events stored, Calf lanes opened, events stored as `malformed`, SDK message types with no route, store write and read time, database size, naming the top sessions per measure; (4) judge the renderer by reading it (jsdom has no layout), estimating what the largest sessions would put on screen; (5) write the findings up and turn each defect or risk into a backlog row with a check command.
- **Human checks:** none predicted; every measure is a script run.
