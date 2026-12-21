// frozen: 20261221-1908-pod-model-backend, Gate 2
/**
 * CONTRACT C5 - the renderer's backend form, the New Pod draft, and the Pod
 * settings dialog's fixed copy. Declarations only.
 *
 * Boundary between T4 (implementer: the form state module, the `BackendForm`
 * component, the New Pod dialog, `NewPodDraft`) and T5 (consumer: the Pod
 * settings dialog, the Pod tab's settings button, `PodsChrome`).
 *
 * Source homes:
 *   - Section 1 and 2: `src/renderer/src/pods/backend-form-state.ts` (new, T4).
 *   - Section 3: `src/renderer/src/pods/BackendForm.tsx` (new, T4).
 *   - Section 4: `NewPodDraft` in `src/renderer/src/contracts/renderer-view.ts` (T4).
 *   - Section 5: `src/renderer/src/pods/PodSettingsDialog.tsx` (new, T5) and
 *     `src/renderer/src/pods/PodTab.tsx` (T5).
 *
 * No id here joins the frozen `TEST_IDS` object: each new test id is a
 * component-local constant, as `POD_TAB_DELETE_TEST_ID` is (`TEST_IDS` is
 * pinned key by key by `src/renderer/src/transcript/test-ids.test.tsx`).
 *
 * Resolved inputs, read at base 0e27518:
 *   - The New Pod dialog's raw rows are labelled `Variable <n> name`,
 *     `Variable <n> value`, `Remove variable <n>` and `Add variable`
 *     (`src/renderer/src/pods/NewPodDialog.tsx:286-345`), and the dialog
 *     trims a row's name and keeps its value verbatim (`:161-165`).
 *   - `hygiene.test.ts` requires EXACTLY four full-window scrims, naming
 *     `NewPodDialog.module.css: .scrim` among them
 *     (`src/renderer/src/__tests__/hygiene.test.ts:1505-1510`, `:1645-1667`).
 *     The settings dialog therefore draws its overlay with
 *     `NewPodDialog.module.css`'s `.scrim` and declares no full-window rule
 *     of its own.
 *   - `src/renderer/src/state/store.ts:729-736` forwards an
 *     `UpdatePodRequest` whole and applies the returned Pod; no state-layer
 *     change is needed.
 */

import type {
  BackendId,
  ProtectedName,
  RawEnvRow,
  SecretEdit,
} from './C1-pod-backend';

// ---------------------------------------------------------------------------
// 1. Form state (T4, `backend-form-state.ts`)
// ---------------------------------------------------------------------------

export interface EnvRowState extends RawEnvRow {
  /** Stable React key. Unique within one state. */
  id: number;
}

export interface BackendFormState {
  backend: BackendId;
  /**
   * Text values for EVERY text field of EVERY backend, by variable name, so
   * switching backend and back keeps what was typed. Only the chosen
   * backend's fields are rendered and composed.
   */
  fields: Record<string, string>;
  /** Intent per secret field; an absent name means keep. */
  secrets: Partial<Record<ProtectedName, SecretEdit>>;
  /** The Model field's text, untrimmed. */
  model: string;
  raw: EnvRowState[];
}

/**
 * `backend: 'anthropic'`, every text field of every backend `''`, no secret
 * edit, model `''`, and ONE raw row `{ id: 0, name: '', value: '' }`.
 */
export declare function emptyBackendFormState(): BackendFormState;

/**
 * The state a Pod's settings open with: `splitEnvOverrides(source.envOverrides)`
 * (contract C1) gives `backend`, its fields (laid over every text field `''`)
 * and the raw rows, numbered `id` 0, 1, ... in split order, or ONE empty row
 * `{ id: 0, name: '', value: '' }` when split leaves none; no secret edit;
 * `model` is `source.model ?? ''`.
 */
export declare function backendFormStateFrom(source: {
  envOverrides: Readonly<Record<string, string>>;
  model: string | null;
}): BackendFormState;

export interface BackendFormRequest {
  envOverrides: Record<string, string>;
  model: string | null;
  /** Only the names that change; `{}` when none. */
  secrets: Partial<Record<ProtectedName, string | null>>;
}

/**
 * `envOverrides`: `composeEnvOverrides({ backend, fields, raw })` with the
 * rows' `name` and `value`; `model`: `normalizeModel(state.model)`;
 * `secrets`: `composeSecretChanges(backend, state.secrets, storedSecretNames)`.
 */
export declare function backendFormRequest(
  state: BackendFormState,
  storedSecretNames: readonly string[],
): BackendFormRequest;

/**
 * The names of the chosen backend's REQUIRED text fields whose value trims to
 * `''`, in field order. `[]` when the form may be submitted.
 */
export declare function missingRequiredFields(state: BackendFormState): string[];

// ---------------------------------------------------------------------------
// 2. Fixed copy (T4, `backend-form-state.ts`)
// ---------------------------------------------------------------------------

/** EXACTLY these strings. Field and backend labels come from C1's `BACKENDS`. */
export declare const BACKEND_FORM_COPY: {
  /** The backend choice group's legend. */
  readonly backendLegend: 'Backend';
  /** The Model field's label. */
  readonly modelLabel: 'Model';
  /** Shown under the Model field. */
  readonly modelHint: 'Leave empty to use the Claude Code default model.';
  /** The raw rows group's heading (it replaces "Environment overrides (optional)"). */
  readonly rawHeading: 'Other environment variables (optional)';
  /** Status of a secret field whose secret is stored and kept. */
  readonly secretStored: 'Set. The value is not shown.';
  /** Status of a secret field whose stored secret will be cleared. */
  readonly secretWillClear: 'Will be cleared when you save.';
};

/** `Replace <label>`: the accessible name of a stored secret's Replace button. */
export declare function replaceSecretName(label: string): string;
/** `Clear <label>`: the accessible name of a stored secret's Clear button. */
export declare function clearSecretName(label: string): string;
/** `Keep <label>`: the accessible name of the button that returns a replaced or cleared secret to keep. */
export declare function keepSecretName(label: string): string;

// ---------------------------------------------------------------------------
// 3. The component (T4, `BackendForm.tsx`)
// ---------------------------------------------------------------------------

/**
 * A controlled, presentational form section: it holds no state of its own
 * beyond what `value` carries, fetches nothing and reaches no hook from
 * `renderer-state`. Rendered inside the New Pod dialog's form and the Pod
 * settings dialog's form.
 *
 * Renders, in order:
 *   1. a `fieldset` whose `legend` is `backendLegend`, with one radio per
 *      backend in `BACKEND_IDS` order, each labelled by `BACKENDS[id].label`;
 *   2. the chosen backend's fields in `BACKENDS[backend].fields` order, each
 *      control labelled (programmatically) by the field's `label`, with its
 *      `hint` under it when not null:
 *        - a text field: a text input bound to `value.fields[name]`;
 *          `required` fields carry `aria-required="true"`;
 *        - a secret field whose name is in `storedSecretNames` and whose
 *          edit is keep (or absent): NO input and NO value; the status text
 *          `secretStored`, a button named `replaceSecretName(label)` (edit
 *          becomes `{ kind: 'set', value: '' }`) and a button named
 *          `clearSecretName(label)` (edit becomes `{ kind: 'clear' }`);
 *        - a stored secret whose edit is clear: the status text
 *          `secretWillClear` and a button named `keepSecretName(label)`;
 *        - a secret field whose edit is set, or which is not stored: an
 *          input of `type="password"` labelled by the field's `label`,
 *          bound to the edit's value (`''` when there is no edit); for a
 *          stored secret, also a button named `keepSecretName(label)`;
 *   3. a text input labelled `modelLabel`, with `modelHint` under it;
 *   4. the raw rows group, headed `rawHeading`, with the row labels, the
 *      remove buttons and the Add variable button the New Pod dialog has at
 *      base (resolved inputs above). A new row's `id` is one more than the
 *      greatest `id` in `value.raw`, or 0 when there is none.
 *
 * Every change is reported through `onChange` with a whole new state.
 */
export interface BackendFormProps {
  /** Prefix for element ids, unique per dialog: `'new-pod'` or `'pod-settings'`. */
  idPrefix: string;
  value: BackendFormState;
  onChange(next: BackendFormState): void;
  /** `Pod.secretNames` in the settings dialog; `[]` in the New Pod dialog. */
  storedSecretNames: readonly string[];
  /** Disables every control while a request is in flight. */
  disabled: boolean;
}

// ---------------------------------------------------------------------------
// 4. The New Pod draft (T4, `renderer-view.ts`)
// ---------------------------------------------------------------------------

/**
 * Appended to `NewPodDraft`. Both REQUIRED. The dialog fills them from
 * `backendFormRequest(state, [])` (`envOverrides`, `model`) and
 * `composeNewPodSecrets(state.backend, state.secrets)` (`secrets`).
 * Create stays disabled while `missingRequiredFields(state)` is not `[]`.
 *
 * `PodsChrome.handleCreate` (T5) sends
 * `{ title, cwd, permissionMode, envOverrides, ...(model !== null ? { model } : {}), ...(secrets has a key ? { secrets } : {}) }`,
 * so a create with no model and no secret sends exactly the request it sent
 * at base.
 */
export interface NewPodDraftAdditions {
  model: string | null;
  secrets: Partial<Record<ProtectedName, string>>;
}

// ---------------------------------------------------------------------------
// 5. The Pod settings dialog and the tab's settings button (T5)
// ---------------------------------------------------------------------------

/**
 * EXACTLY this sentence, shown in the dialog above its buttons, exported from
 * `PodSettingsDialog.tsx`. Overrides, model and secrets all take effect at
 * the Pod's next session start; nothing is applied to a running session.
 */
export declare const POD_SETTINGS_NEXT_START_NOTE: 'Changes take effect the next time this Pod starts.';

/** The dialog's heading: `Pod settings: <title>`. Exported from `PodSettingsDialog.tsx`. */
export declare function podSettingsHeading(title: string): string;

/** `data-testid` of the settings dialog element. Exported from `PodSettingsDialog.tsx`. */
export declare const POD_SETTINGS_DIALOG_TEST_ID: 'pod-settings-dialog';

/**
 * The settings control on each Pod tab, a `<button type="button">` placed
 * immediately before the Delete control, outside the tab's select button.
 * Accessible name `Settings for <title>`; `data-testid`
 * `pod-tab-settings:<podId>`, from this constant exported by `PodTab.tsx`.
 * Its glyph rides in an `aria-hidden` span carrying `data-icon="settings"`.
 * Present for every Pod in every status.
 */
export declare const POD_TAB_SETTINGS_TEST_ID: 'pod-tab-settings';

/**
 * The dialog (T5), owned by `PodsChrome` as the delete dialog is:
 *   - opens prefilled with `backendFormStateFrom(pod)` and
 *     `storedSecretNames = pod.secretNames`, for the Pod whose settings
 *     button was pressed;
 *   - Save calls `actions.updatePod({ podId, envOverrides, model, ...(secrets has a key ? { secrets } : {}) })`
 *     from `backendFormRequest(state, pod.secretNames)`: the overrides and
 *     the model always, the secrets only when one changes;
 *   - Save is disabled while `missingRequiredFields(state)` is not `[]` and
 *     while the request is in flight;
 *   - on failure the dialog stays open, keeps the user's input, and shows
 *     the failure's message verbatim inside the dialog (`role="alert"`);
 *   - on success it closes and raises the success notice
 *     `Pod settings saved: <title>` under the key `pod-settings`;
 *   - Cancel and Escape close it and send nothing; focus moves into the
 *     dialog when it opens and returns to the settings button when it closes;
 *   - it is a `role="dialog"` element with `aria-modal="true"`, labelled by
 *     its heading.
 */
export type PodSettingsDialogRules = never;
