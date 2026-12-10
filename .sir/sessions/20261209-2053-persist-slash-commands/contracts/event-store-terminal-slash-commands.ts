// frozen: 20261209-2053-persist-slash-commands, Gate 2

/**
 * CONTRACT C2 - EventStore.getTerminalSlashCommands / setTerminalSlashCommands
 * Defined by T1 (database). Consumed by T2 (backend, PodManager): the read when
 * a session starts, the write on every `system`/`init` the live session
 * ingests.
 *
 * Source home: `src/shared/contracts/event-store.ts`, inside the existing
 * `EventStore` interface (T1 owns that file), implemented by `SqliteEventStore`
 * in `src/main/store/sqlite-event-store.ts`. Consumers import the interface
 * from there; nobody re-declares it.
 *
 * Storage: the `pod_terminal_slash_commands` table of migration 10 (contract
 * C1), one row per Pod, `names` holding a JSON array of strings.
 *
 * Both methods are SYNCHRONOUS, like every other `EventStore` method; callers
 * must not await them.
 */

import type { PodId } from '../../../../src/shared/contracts/events';

export interface EventStoreTerminalSlashCommandsAddition {
  /**
   * The Pod's stored terminal slash-command set, in the order it was written,
   * or `[]` when nothing is stored for the Pod (never written, or written as
   * an empty set). The array returned is a fresh copy.
   *
   * Errors:
   *   - an unknown `podId` is not an error: it returns `[]`, as `readEvents`
   *     does for an unknown Pod.
   *   - a stored `names` value that is not a JSON array whose every member is
   *     a string throws `EventStoreError` (`IO`), as `rows.ts` does for corrupt
   *     JSON in any other column. Nothing is repaired or rewritten.
   *   - a database failure throws `EventStoreError` (`IO`) through the store's
   *     `guard(...)` wrapper, like every other read.
   *
   * Read-only: writes nothing.
   */
  getTerminalSlashCommands(podId: PodId): string[];

  /**
   * REPLACES the Pod's stored terminal slash-command set with `names`, in the
   * order given. `[]` is stored as an empty set, not as "nothing stored"; the
   * two read back the same through `getTerminalSlashCommands`.
   *
   * Writes the `pod_terminal_slash_commands` row and nothing else: the `pods`
   * row is untouched, so `lastActiveAt` (which `updatePod` refreshes) does not
   * move, and no lane or event row is written.
   *
   * Idempotent: writing the same `names` twice leaves the same row.
   *
   * Errors:
   *   - no Pod row has `podId`: throws `EventStoreError` (`NOT_FOUND`) and
   *     writes nothing. Pre-checked, as `createLane` does
   *     (`sqlite-event-store.ts:253-256` at 7026037), so a missing Pod is
   *     reported as NOT_FOUND and not as the foreign-key CONFLICT the database
   *     would otherwise raise.
   *   - a database failure throws `EventStoreError` (`IO`) through `guard(...)`
   *     and leaves the previously stored set as it was.
   */
  setTerminalSlashCommands(podId: PodId, names: readonly string[]): void;
}
