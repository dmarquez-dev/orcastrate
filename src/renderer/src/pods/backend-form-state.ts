/**
 * The backend form's state, and the request it composes.
 *
 * Every variable name, label and backend comes from `@shared/pod-backend`,
 * the one home of those values; this module names none of them itself.
 */

import {
  BACKEND_IDS,
  BACKENDS,
  composeEnvOverrides,
  composeSecretChanges,
  normalizeModel,
  splitEnvOverrides,
  type BackendDefinition,
  type BackendId,
  type ProtectedName,
  type RawEnvRow,
  type SecretEdit,
} from '@shared/pod-backend';

// ---------------------------------------------------------------------------
// Form state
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

/** `BACKENDS[id]` widened to the shape every backend shares. */
export function backendDefinitionOf(id: BackendId): BackendDefinition {
  return BACKENDS[id];
}

/** Every text field of every backend, each `''`. */
function emptyFields(): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const id of BACKEND_IDS) {
    for (const field of backendDefinitionOf(id).fields) {
      if (field.kind === 'text') fields[field.name] = '';
    }
  }
  return fields;
}

function emptyRow(): EnvRowState {
  return { id: 0, name: '', value: '' };
}

/**
 * `backend: 'anthropic'`, every text field of every backend `''`, no secret
 * edit, model `''`, and ONE raw row `{ id: 0, name: '', value: '' }`.
 */
export function emptyBackendFormState(): BackendFormState {
  return { backend: 'anthropic', fields: emptyFields(), secrets: {}, model: '', raw: [emptyRow()] };
}

/**
 * The state a Pod's settings open with: the split overrides give the backend,
 * its fields (laid over every text field `''`) and the raw rows, numbered in
 * split order, or ONE empty row when the split leaves none; no secret edit;
 * the model's text, `''` for none.
 */
export function backendFormStateFrom(source: {
  envOverrides: Readonly<Record<string, string>>;
  model: string | null;
}): BackendFormState {
  const split = splitEnvOverrides(source.envOverrides);
  const raw = split.raw.map((row, index) => ({ id: index, name: row.name, value: row.value }));
  return {
    backend: split.backend,
    fields: { ...emptyFields(), ...split.fields },
    secrets: {},
    model: source.model ?? '',
    raw: raw.length === 0 ? [emptyRow()] : raw,
  };
}

// ---------------------------------------------------------------------------
// The request
// ---------------------------------------------------------------------------

export interface BackendFormRequest {
  envOverrides: Record<string, string>;
  model: string | null;
  /** Only the names that change; `{}` when none. */
  secrets: Partial<Record<ProtectedName, string | null>>;
}

export function backendFormRequest(
  state: BackendFormState,
  storedSecretNames: readonly string[],
): BackendFormRequest {
  return {
    envOverrides: composeEnvOverrides({
      backend: state.backend,
      fields: state.fields,
      raw: state.raw.map((row) => ({ name: row.name, value: row.value })),
    }),
    model: normalizeModel(state.model),
    secrets: composeSecretChanges(state.backend, state.secrets, storedSecretNames),
  };
}

/**
 * The names of the chosen backend's REQUIRED text fields whose value trims to
 * `''`, in field order. `[]` when the form may be submitted.
 */
export function missingRequiredFields(state: BackendFormState): string[] {
  return backendDefinitionOf(state.backend)
    .fields.filter(
      (field) =>
        field.kind === 'text' && field.required && (state.fields[field.name] ?? '').trim() === '',
    )
    .map((field) => field.name);
}

// ---------------------------------------------------------------------------
// Fixed copy
// ---------------------------------------------------------------------------

/** EXACTLY these strings. Field and backend labels come from `BACKENDS`. */
export const BACKEND_FORM_COPY = {
  backendLegend: 'Backend',
  modelLabel: 'Model',
  modelHint: 'Leave empty to use the Claude Code default model.',
  rawHeading: 'Other environment variables (optional)',
  secretStored: 'Set. The value is not shown.',
  secretWillClear: 'Will be cleared when you save.',
} as const;

/** The accessible name of a stored secret's Replace button. */
export function replaceSecretName(label: string): string {
  return `Replace ${label}`;
}

/** The accessible name of a stored secret's Clear button. */
export function clearSecretName(label: string): string {
  return `Clear ${label}`;
}

/** The accessible name of the button that returns a replaced or cleared secret to keep. */
export function keepSecretName(label: string): string {
  return `Keep ${label}`;
}
