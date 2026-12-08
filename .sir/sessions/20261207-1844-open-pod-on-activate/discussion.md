# A closed Pod starts only through a deliberate Start or Resume

Today a message sent to a closed Pod opens it first. Change that. A closed Pod's composer becomes read-only, with a note, and a **Start** or **Resume** button replaces Send. That button is the only thing that opens a closed Pod, so a Claude Code process is spawned only by a deliberate click. This mirrors the beached Pod's read-only composer and Reconnect button. It also supersedes backlog row 38 (`.sir/backlog.md:38`, from 20261207-1804-slash-argument-hint): once Start or Resume runs, main pushes the command list before the user can type anything.

The session id keeps its original topic, `open-pod-on-activate`, which E1 named before E2 replaced it. The branch is still `feat/open-pod-on-activate`.

## Context

- PR mode · gh ready. Preflight found no `CLAUDE.md` or auto-memory line that overrides the PR closeout. Base `main` at `a1fdaa2`.
- **The beached precedent, which this design copies.**
  - `deriveComposer` (`src/renderer/src/state/workspace-provider.tsx:375-402`) maps `'beached'` to `disabledReason: 'beached'`, and a pending permission on an open status to `'awaiting-permission'`. Everything else, `'closed'` included, maps to `null`, enabled.
  - The contract states the same mapping at `src/renderer/src/contracts/renderer-state.ts:521-530`, including the sentence "A `'closed'` Pod's composer is ENABLED … sending a message is what opens it".
  - `Composer.tsx` holds the copy for each disabled reason (`src/renderer/src/composer/Composer.tsx:51-67`). It renders the Reconnect button, `COMPOSER_RECONNECT_TEST_ID`, only for `disabledReason === 'beached'` (`:59-62`, `:307-314`).
  - The reconnect action and its notifications, keyed `pod-open`, are in `src/renderer/src/pods/pod-lifecycle-actions.ts:58-80`.
- **The open-on-send path this design removes.** `sendComposer` (`src/renderer/src/state/store.ts:805-864`) reads `opensFirst` as the call starts: not tombstoned, and Pod-list status `'closed'`. When it holds, the call issues `pods.open` under the same `composerSending` flag, applies the result, re-reads the tombstone, and only then issues `pods.send`.
- **What `pods.open` does in main.**
  - It opens with a resume attempt: `this.#start(pod, true)` (`src/main/pod-manager/pod-manager.ts:495`).
  - It coalesces concurrent opens (`:490-499`).
  - On success it writes `'idle'`, pushes `podStatus`, and starts the slash-command read without awaiting it (`:742-749`). That read pushes `podCommands`.
  - On a start failure that is not a resume rejection, it marks the Pod beached, pushes that status, and rethrows (`:732-739`, `:1676-1677`).
- `Pod.ccSessionId` is `null` before the Pod's first turn, and again after a rejected resume until the fresh session's id arrives (`src/shared/contracts/events.ts:212-217`). The renderer holds it on every Pod row.
- `pods.list` restores rows, not processes. Every Pod comes back `'closed'` after a restart (`src/renderer/src/__tests__/pod-open.e2e.test.tsx:5-9`).
- A Pod is created closed and is deliberately not opened (`store.ts:670-674`, pinned by `store.test.ts:1897-1911` and `pod-lifecycle.test.tsx:202-219`). That stays.
- **Tests known in discuss to pin "a send opens a closed Pod" or "a closed Pod's composer is enabled".** This list is what was read in discuss, not a census; the spec phase takes the census.
  - `pod-open.e2e.test.tsx`: its header at `:5-9`, the keyboard start at `:153`, the send-open failure at `:255-283`, and the restart drive at `:285-304`.
  - `src/renderer/src/state/composer-send-open.test.ts`, the whole file.
  - `workspace-provider.test.tsx` I3 at `:694-708` and I4 at `:710-733`.
  - `pod-controls.e2e.test.tsx:346`.
  - `pod-stop.e2e.test.tsx:936-945`.
  - `failure-paths.e2e.test.tsx:717`.
  - `message-alerting.e2e.test.tsx:287` (S4).
  - `pod-lifecycle.test.tsx:86-98`.

## Decisions

- **Track: Standard** (Gate 1). It still holds: the change is larger than at Gate 1, because it reverses a design that tests pin across many files.
- **E1 (ambiguous), answered at Gate 1, then superseded by E2.** Question: which activations should open a closed Pod? The options were:
  1. A tab click only.
  2. Every activation.
  3. Spawn nothing.
  
  Answer: "Tab click and first message (whichever first) start the pod". E2 replaced it before the spec phase began, so nothing was built on it.
- **E2 (ambiguous), raised by the user after Gate 1, resolved in discuss.** Question: should a closed Pod instead show a read-only composer with a deliberate start control, and should sending never open a Pod? The options were:
  1. Adopt it. This was recommended; the repo evidence is the beached precedent in `Composer.tsx:51-67` and `:307-314`, `pod-lifecycle-actions.ts:58-80` and `workspace-provider.tsx:375-402`.
  2. Keep E1's answer.
  
  Answer: **Adopt it.** Second question: what should the button read? The options were:
  1. "Start" when `ccSessionId` is null and "Resume" otherwise. This was recommended; the repo evidence is `events.ts:212-217` and `pod-manager.ts:495`.
  2. Always "Resume".
  3. Always "Start".
  
  Answer: **"Start" or "Resume", by `ccSessionId`.**
- **A closed Pod's composer is disabled.** `deriveComposer` maps status `'closed'` to a new `disabledReason`, `'closed'`, so the Pod shows `disabled: true`. The contract union and its docblock at `renderer-state.ts:521-530` change to match. `Composer.tsx` gets copy for the new reason: a note saying the Pod is stopped and must be started or resumed before sending.
- **The Send button's place shows Start or Resume for a closed Pod**, in the same position the beached Pod's Reconnect takes. It reads "Start" when the Pod's `ccSessionId` is `null` and "Resume" when it is not. It has its own `data-testid`. Reconnect stays as it is, and stays beached-only.
- **Start or Resume calls `openPod`, never `reconnectPod`**, through a lifecycle action hook beside the reconnect one in `pod-lifecycle-actions.ts`. On success it applies the opened Pod, as `openPod` does today (`store.ts:741-748`). The composer then becomes enabled through the status `'idle'` that main pushes.
- **Notifications mirror Reconnect's** (discuss default, from the precedent at `pod-lifecycle-actions.ts:58-80`).
  - Success raises an info notification naming the Pod, worded for the verb that was shown, keyed `pod-open`.
  - Failure raises the error message verbatim, keyed `pod-open`.
  - On a failed start main also beaches the Pod, so the composer flips to the beached note with Reconnect.
  - The spec phase settles the exact wording and checks `src/renderer/src/pods/wording.test.ts` for guards on it.
- **Sending never opens a Pod.**
  - `sendComposer` loses its `opensFirst` branch, along with its tombstone re-read, from `store.ts:838-864`, and its docblock at `:809-821` loses the "SENDING OPENS A CLOSED POD" paragraph.
  - A `sendComposer` call for a Pod whose status is `'closed'` issues no IPC. It returns a local error, which the spec phase defines, the way an empty text returns a local `INVALID_ARGUMENT`.
  - The UI cannot reach that call, because the composer is disabled.
- **The startup auto-select (`store.ts:651-654`), the post-Create activation (`store.ts:669`, `PodsChrome.tsx:205`) and a tab click (`PodsChrome.tsx:94-96`) open nothing.** `setActivePod` is unchanged.
- **Any draft text the closed Pod holds is kept, not cleared.** Whether it stays visible in the read-only textarea follows whatever the beached composer does today; the spec phase reads that and states it.
- **Backlog row 38 is removed at Gate 3 as superseded.** A closed Pod no longer offers a composer, so it cannot offer commands, and after Start or Resume the command list arrives before any text can be typed. The `.sir/backlog.md` edit names this session.
- **Rewrite every test that pins open-on-send or an enabled closed composer** to the new behaviour, from the spec phase's census. `composer-send-open.test.ts` is rewritten or replaced, not deleted silently: its tombstone cases move to the Start/Resume path where they still apply.
- **New tests:**
  - A closed Pod's composer is disabled and shows the closed note and the button. The button reads "Start" when `ccSessionId` is null and "Resume" when it is not, and both forms come from one fixture.
  - Activating the button calls `pods.open` once and never `pods.reconnect`.
  - A beached Pod still shows Reconnect and no Start or Resume.
  - An open Pod shows Send and neither control.
  - A store-level `sendComposer` on a closed Pod issues no IPC.
  - A failed open shows the error and leaves the Pod not open.
- **Human check H1:** in the real app, after a restart, a listed Pod shows a read-only composer with Resume, or Start for a Pod that never ran a turn. Click it, wait for the composer to enable, then type `/`; the command list appears without sending anything. No migration is involved.
- **Models:** implementers and the reviewer on opus, `sir-git` on haiku.
- **Branch:** `feat/open-pod-on-activate`.
