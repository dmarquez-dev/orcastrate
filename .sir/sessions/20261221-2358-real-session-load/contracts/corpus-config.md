# Contract: corpus config

Boundary between: the orchestrator (writes the private config after Gate 2), T1 (the harness reads it: `replay`, `leak-scan`), T2 (passes it to the harness for the corpus run), and the orchestrator again (passes it to `leak-scan` for the whole-branch scan, D15).

The private config lives **outside the repository**. Where it lives is a Gate 2 decision; its path is handed to each task at dispatch and is never written into a committed file. T1 also ships one **synthetic** config, `probe/session-load/fixtures/corpus-config.json`, for the self-check; that file holds no real path and no real project name.

## Format

One UTF-8 JSON object.

```ts
interface CorpusConfig {
  /** Must be 1. */
  version: 1;
  /**
   * Label -> transcript folder. Keys: a non-empty subset of "A".."F", single
   * upper-case letters only. Values: a non-empty string naming a directory.
   * A relative value resolves against the directory that holds the config file;
   * an absolute value is used as given.
   */
  labels: Partial<Record<'A' | 'B' | 'C' | 'D' | 'E' | 'F', string>>;
  /**
   * Optional. Strings `leak-scan` reports as `denylist` hits, matched
   * case-insensitively as plain substrings (not regular expressions). Each
   * entry is a non-empty string. Absent means [].
   */
  denylist?: string[];
}
```

No other top-level key is allowed.

## Validation (read once, at startup, before any transcript is opened)

`replay` and `leak-scan` both validate the whole config before doing anything else, per the backend discipline's **Configuration** rule. Each of these is a usage error: exit code `2`, one line on stderr naming the offending key or value, and no transcript opened and no file written:

- the file is missing or is not valid JSON;
- `version` is absent or is not the number `1`;
- `labels` is absent, is not an object, or is empty;
- a `labels` key is not one of `A`..`F`;
- a `labels` value is not a non-empty string, or does not name an existing directory;
- `denylist` is present and is not an array of non-empty strings;
- any other top-level key is present.

The stderr line names keys and labels only. It never prints a `labels` value or a `denylist` entry, because both are private.

## What the harness reads under a label's folder

- **Top-level transcripts:** every regular file directly in the folder whose name ends in `.jsonl`. Nothing else at the top level is read.
- **Subagent transcripts of a top-level transcript `<name>.jsonl`:** every file matching `<folder>/<name>/subagents/*.jsonl`, each with its optional sibling `<same basename>.meta.json`.
- **Unattached subagent files:** a `*/subagents/*.jsonl` file whose `<name>` has no top-level `<name>.jsonl` beside it. They are counted (`run.json`, see `harness-cli.md`) and never fed.

Sibling folders the config does not name are never read, which is how sessions started inside worktree folders stay out of the corpus.
