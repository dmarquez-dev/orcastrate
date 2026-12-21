/**
 * The backends a Pod can run against, the secret variables, and the reading
 * and writing of a Pod's `envOverrides` as "a backend, its fields and the
 * rest".
 *
 * This file is the ONE home of every value below: main and the renderer both
 * import it from here, and a second copy of any of them anywhere else is a
 * defect.
 *
 * PURE. It imports nothing at runtime and reads no `process`, no `window`, no
 * Node builtin and no `electron`, because it is compiled for the renderer as
 * well as for main (the renderer's tsconfig declares no ambient types at all).
 *
 * The variable names are the Claude Code CLI's own: its Bedrock setup writes
 * `CLAUDE_CODE_USE_BEDROCK: "1"`, `AWS_REGION`, and `AWS_PROFILE` or
 * `AWS_BEARER_TOKEN_BEDROCK`; its Vertex setup writes `CLAUDE_CODE_USE_VERTEX`,
 * `ANTHROPIC_VERTEX_PROJECT_ID` and `CLOUD_ML_REGION`; its provider check reads
 * Bedrock before Vertex. `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN`
 * configure a custom endpoint.
 */

// ---------------------------------------------------------------------------
// Backends
// ---------------------------------------------------------------------------

export type BackendId = 'anthropic' | 'bedrock' | 'vertex' | 'custom';

/** Every backend, in the order the form offers them. */
export const BACKEND_IDS = ['anthropic', 'bedrock', 'vertex', 'custom'] as const;

/**
 * The three secret variables. A secret is never written into a Pod's
 * `envOverrides`: it travels as `secrets` in the IPC request and is stored
 * encrypted.
 */
export const PROTECTED_NAMES = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'AWS_BEARER_TOKEN_BEDROCK',
] as const;

export type ProtectedName = (typeof PROTECTED_NAMES)[number];

/** One variable a backend's form shows. */
export interface BackendField {
  /** The environment variable the field writes. */
  readonly name: string;
  /** The field's visible label and accessible name. */
  readonly label: string;
  /**
   * `'text'`: the value is written into `envOverrides`.
   * `'secret'`: `name` is a `ProtectedName`; the value travels as a secret.
   */
  readonly kind: 'text' | 'secret';
  /**
   * A required text field left empty (after trimming) disables Create in the
   * New Pod dialog and Save in the Pod settings dialog. Only text fields are
   * required.
   */
  readonly required: boolean;
  /** One line shown under the field, or null for none. */
  readonly hint: string | null;
}

export interface BackendDefinition {
  readonly id: BackendId;
  /** The backend choice's visible label and accessible name. */
  readonly label: string;
  /** Variables written with a fixed value whenever this backend is chosen. */
  readonly switches: Readonly<Record<string, string>>;
  /** In the order the form shows them. */
  readonly fields: readonly BackendField[];
}

/**
 * The four backends. Field order within each backend is the order the form
 * renders.
 */
export const BACKENDS = {
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic',
    switches: {},
    fields: [
      {
        name: 'ANTHROPIC_API_KEY',
        label: 'API key',
        kind: 'secret',
        required: false,
        hint: 'Leave empty to use the Claude Code login.',
      },
    ],
  },
  bedrock: {
    id: 'bedrock',
    label: 'Amazon Bedrock',
    switches: { CLAUDE_CODE_USE_BEDROCK: '1' },
    fields: [
      {
        name: 'AWS_REGION',
        label: 'AWS region',
        kind: 'text',
        required: true,
        hint: null,
      },
      {
        name: 'AWS_PROFILE',
        label: 'AWS profile',
        kind: 'text',
        required: false,
        hint: 'Leave empty to use the default AWS credentials.',
      },
      {
        name: 'AWS_BEARER_TOKEN_BEDROCK',
        label: 'Bedrock API key',
        kind: 'secret',
        required: false,
        hint: null,
      },
    ],
  },
  vertex: {
    id: 'vertex',
    label: 'Google Vertex AI',
    switches: { CLAUDE_CODE_USE_VERTEX: '1' },
    fields: [
      {
        name: 'ANTHROPIC_VERTEX_PROJECT_ID',
        label: 'Google Cloud project ID',
        kind: 'text',
        required: true,
        hint: null,
      },
      {
        name: 'CLOUD_ML_REGION',
        label: 'Region',
        kind: 'text',
        required: false,
        hint: 'Leave empty for the Claude Code default region.',
      },
    ],
  },
  custom: {
    id: 'custom',
    label: 'Custom base URL',
    switches: {},
    fields: [
      {
        name: 'ANTHROPIC_BASE_URL',
        label: 'Base URL',
        kind: 'text',
        required: true,
        hint: null,
      },
      {
        name: 'ANTHROPIC_AUTH_TOKEN',
        label: 'Auth token',
        kind: 'secret',
        required: false,
        hint: null,
      },
    ],
  },
} as const satisfies { readonly [K in BackendId]: BackendDefinition & { readonly id: K } };

/** `BACKENDS[id]` widened to the shape every backend shares. */
function definitionOf(id: BackendId): BackendDefinition {
  return BACKENDS[id];
}

function switchNamesOf(id: BackendId): string[] {
  return Object.keys(definitionOf(id).switches);
}

function textFieldNamesOf(id: BackendId): string[] {
  return definitionOf(id)
    .fields.filter((field) => field.kind === 'text')
    .map((field) => field.name);
}

function secretFieldNamesOf(id: BackendId): ProtectedName[] {
  const names: ProtectedName[] = [];
  for (const field of definitionOf(id).fields) {
    if (field.kind !== 'secret') continue;
    const name = PROTECTED_NAMES.find((candidate) => candidate === field.name);
    if (name !== undefined) names.push(name);
  }
  return names;
}

/**
 * The detection order, first match wins: each backend other than Anthropic
 * and the one variable whose being set selects it. The names are typed
 * against `BACKENDS`, so a renamed switch or field fails to compile here.
 */
const SELECTORS: readonly {
  readonly backend: Exclude<BackendId, 'anthropic'>;
  readonly name:
    | keyof (typeof BACKENDS)['bedrock']['switches']
    | keyof (typeof BACKENDS)['vertex']['switches']
    | (typeof BACKENDS)['custom']['fields'][0]['name'];
}[] = [
  { backend: 'bedrock', name: 'CLAUDE_CODE_USE_BEDROCK' },
  { backend: 'vertex', name: 'CLAUDE_CODE_USE_VERTEX' },
  { backend: 'custom', name: 'ANTHROPIC_BASE_URL' },
];

/** The selector names that outrank `id` in the detection order. */
function outrankingSelectorNamesOf(id: BackendId): string[] {
  const index = SELECTORS.findIndex((selector) => selector.backend === id);
  const end = index === -1 ? SELECTORS.length : index;
  return SELECTORS.slice(0, end).map((selector) => selector.name);
}

// ---------------------------------------------------------------------------
// Protected names
// ---------------------------------------------------------------------------

/**
 * True when `key` names a protected variable, COMPARED WITHOUT REGARD TO
 * CASE. Windows environment names are case-insensitive, so
 * `anthropic_api_key` in a Pod's overrides would reach the CLI as the API key
 * and must be refused like the canonical spelling. `''` is not protected.
 */
export function isProtectedName(key: string): boolean {
  return protectedNameOf(key) !== null;
}

/**
 * The canonical `ProtectedName` that `key` spells, compared without regard to
 * case, or null when `key` is not protected.
 */
export function protectedNameOf(key: string): ProtectedName | null {
  const upper = key.toUpperCase();
  return PROTECTED_NAMES.find((name) => name === upper) ?? null;
}

// ---------------------------------------------------------------------------
// Splitting and composing a Pod's envOverrides
// ---------------------------------------------------------------------------

/** One name/value row of the form's "other variables" list. */
export interface RawEnvRow {
  name: string;
  value: string;
}

export interface SplitEnvOverrides {
  /** The backend the overrides read as; see `splitEnvOverrides`. */
  backend: BackendId;
  /**
   * One entry for EVERY text field of `backend` (secret fields never appear),
   * keyed by variable name: the override's value, or `''` when the overrides
   * do not hold that name.
   */
  fields: Record<string, string>;
  /**
   * Every override not consumed by `backend`, in the overrides' own key
   * order, values verbatim. Consumed means: one of `backend`'s switch names,
   * or one of its text field names. Everything else stays here, including
   * another backend's variables and any protected name.
   */
  raw: RawEnvRow[];
}

/**
 * Reads a Pod's stored overrides as a backend, its fields and the rest.
 *
 * Detection, first match wins, a name being "set" when the overrides hold it
 * as an exact-case key with a value other than `''`:
 *   1. `CLAUDE_CODE_USE_BEDROCK` set  -> `'bedrock'`
 *   2. `CLAUDE_CODE_USE_VERTEX` set   -> `'vertex'`
 *   3. `ANTHROPIC_BASE_URL` set       -> `'custom'`
 *   4. otherwise                      -> `'anthropic'`
 *
 * A switch's stored value is not carried anywhere: composing writes the
 * backend's own switch value (`'1'`) back. Never throws; reads only.
 */
export function splitEnvOverrides(
  envOverrides: Readonly<Record<string, string>>,
): SplitEnvOverrides {
  const isSet = (name: string): boolean =>
    Object.hasOwn(envOverrides, name) && envOverrides[name] !== '';
  const backend: BackendId =
    SELECTORS.find((selector) => isSet(selector.name))?.backend ?? 'anthropic';

  const switchNames = switchNamesOf(backend);
  const textNames = textFieldNamesOf(backend);

  const fields: Record<string, string> = {};
  for (const name of textNames) {
    fields[name] = Object.hasOwn(envOverrides, name) ? (envOverrides[name] ?? '') : '';
  }

  const raw: RawEnvRow[] = [];
  for (const [name, value] of Object.entries(envOverrides)) {
    if (switchNames.includes(name) || textNames.includes(name)) continue;
    raw.push({ name, value });
  }

  return { backend, fields, raw };
}

export interface BackendOverridesInput {
  backend: BackendId;
  /** Text field values by variable name. Keys that are not text fields of `backend` are ignored. */
  fields: Readonly<Record<string, string>>;
  raw: readonly RawEnvRow[];
}

/**
 * Composes the `envOverrides` a Pod is created or updated with. In order:
 *
 *   1. Each raw row, in order: its name is trimmed; a row whose trimmed name
 *      is `''` is dropped; a row is also dropped when its trimmed name is one
 *      of `backend`'s switch names, one of `backend`'s TEXT field names, or a
 *      detection name that outranks `backend` in `splitEnvOverrides`' order
 *      (so the composed overrides read back as `backend`). The value is kept
 *      verbatim. A later row with the same trimmed name replaces an earlier
 *      one.
 *   2. Each of `backend`'s switches, with its fixed value.
 *   3. Each of `backend`'s text fields whose value, trimmed, is not `''`,
 *      with the trimmed value.
 *
 * Protected names in raw rows are NOT dropped: they are kept so that main
 * refuses the request with INVALID_ARGUMENT rather than a typed token being
 * discarded without a word.
 *
 * Built through a `Map` and `Object.fromEntries`, so a row named `__proto__`
 * becomes an own key rather than touching the result's prototype.
 *
 * Never throws.
 */
export function composeEnvOverrides(input: BackendOverridesInput): Record<string, string> {
  const definition = definitionOf(input.backend);
  const textNames = textFieldNamesOf(input.backend);
  const dropped = new Set<string>([
    ...switchNamesOf(input.backend),
    ...textNames,
    ...outrankingSelectorNamesOf(input.backend),
  ]);

  const composed = new Map<string, string>();
  for (const row of input.raw) {
    const name = row.name.trim();
    if (name === '' || dropped.has(name)) continue;
    composed.set(name, row.value);
  }
  for (const [name, value] of Object.entries(definition.switches)) {
    composed.set(name, value);
  }
  for (const name of textNames) {
    const value = Object.hasOwn(input.fields, name) ? (input.fields[name] ?? '').trim() : '';
    if (value !== '') composed.set(name, value);
  }
  return Object.fromEntries(composed);
}

// ---------------------------------------------------------------------------
// Secrets and the model
// ---------------------------------------------------------------------------

/**
 * What the form intends for one secret field.
 *   - keep:  leave whatever is stored (nothing is stored in a new Pod).
 *   - set:   store `value`. A value that trims to `''` means keep.
 *   - clear: remove the stored secret.
 */
export type SecretEdit = { kind: 'keep' } | { kind: 'set'; value: string } | { kind: 'clear' };

/**
 * The `secrets` of a `pods.update` request: ONLY the names that change.
 *
 *   - For each secret field of `backend`: `set` with a value that trims to
 *     something other than `''` gives `name: <trimmed value>`; `clear` gives
 *     `name: null` when `storedNames` includes the name, and nothing
 *     otherwise; `keep`, an absent edit, and an empty `set` give nothing.
 *   - For each protected name that is NOT a secret field of `backend` and IS
 *     in `storedNames`: `name: null`. Choosing another backend removes the
 *     previous backend's secret, as it removes its other variables.
 *   - Edits for names that are not secret fields of `backend` are ignored.
 *
 * `{}` when nothing changes. Never throws.
 */
export function composeSecretChanges(
  backend: BackendId,
  edits: Readonly<Partial<Record<ProtectedName, SecretEdit>>>,
  storedNames: readonly string[],
): Partial<Record<ProtectedName, string | null>> {
  const ownNames = secretFieldNamesOf(backend);
  const changes: Partial<Record<ProtectedName, string | null>> = {};

  for (const name of ownNames) {
    const edit = edits[name];
    if (edit === undefined) continue;
    if (edit.kind === 'set') {
      const value = edit.value.trim();
      if (value !== '') changes[name] = value;
    } else if (edit.kind === 'clear' && storedNames.includes(name)) {
      changes[name] = null;
    }
  }

  for (const name of PROTECTED_NAMES) {
    if (!ownNames.includes(name) && storedNames.includes(name)) changes[name] = null;
  }

  return changes;
}

/**
 * The `secrets` of a `pods.create` request: `composeSecretChanges(backend,
 * edits, [])`, which can hold no null. `{}` when no secret is entered.
 */
export function composeNewPodSecrets(
  backend: BackendId,
  edits: Readonly<Partial<Record<ProtectedName, SecretEdit>>>,
): Partial<Record<ProtectedName, string>> {
  const changes = composeSecretChanges(backend, edits, []);
  const secrets: Partial<Record<ProtectedName, string>> = {};
  for (const name of PROTECTED_NAMES) {
    const value = changes[name];
    if (typeof value === 'string') secrets[name] = value;
  }
  return secrets;
}

/**
 * The model a Model field's text means: the trimmed text, or null when it
 * trims to `''` (the CLI default applies).
 */
export function normalizeModel(text: string): string | null {
  const model = text.trim();
  return model === '' ? null : model;
}
