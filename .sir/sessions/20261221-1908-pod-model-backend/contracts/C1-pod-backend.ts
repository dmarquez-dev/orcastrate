// frozen: 20261221-1908-pod-model-backend, Gate 2
/**
 * CONTRACT C1 - the shared backend module. Declarations only.
 *
 * Source home: `src/shared/pod-backend.ts`, created and owned by T1. Every
 * declaration below is exported from that file and from nowhere else; main
 * (T3) and the renderer (T4, T5) import it from there. A second copy of any
 * value here, in any file, is a defect.
 *
 * The file is pure: it imports nothing at runtime, reads no `process`, no
 * `window`, no `node:` builtin and no `electron`. It is compiled by both
 * `tsconfig.node.json` and `tsconfig.web.json` (both include
 * `src/shared/**`, and the web one sets `"types": []`).
 *
 * Resolved inputs, read at base 0e27518:
 *   - Variable names are the bundled CLI's own (`claude.exe` in
 *     `@anthropic-ai/claude-agent-sdk-win32-x64`, SDK 0.3.235): its
 *     `/setup-bedrock` writer sets `CLAUDE_CODE_USE_BEDROCK: "1"`,
 *     `AWS_REGION`, and `AWS_PROFILE` or `AWS_BEARER_TOKEN_BEDROCK`; its
 *     `/setup-vertex` writer sets `CLAUDE_CODE_USE_VERTEX`,
 *     `ANTHROPIC_VERTEX_PROJECT_ID` and `CLOUD_ML_REGION`; its provider
 *     check reads Bedrock before Vertex. `ANTHROPIC_BASE_URL` and
 *     `ANTHROPIC_AUTH_TOKEN` configure a custom endpoint.
 *   - The protected set is D1's recommended option (spec Assumptions).
 */

// ---------------------------------------------------------------------------
// 1. Backends
// ---------------------------------------------------------------------------

export type BackendId = 'anthropic' | 'bedrock' | 'vertex' | 'custom';

/** Every backend, in the order the form offers them. */
export declare const BACKEND_IDS: readonly ['anthropic', 'bedrock', 'vertex', 'custom'];

/**
 * The three secret variables. A secret is never written into a Pod's
 * `envOverrides`: it travels as `secrets` in the IPC request (contract C4)
 * and is stored encrypted (contract C2).
 */
export declare const PROTECTED_NAMES: readonly [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'AWS_BEARER_TOKEN_BEDROCK',
];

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
   * New Pod dialog and Save in the Pod settings dialog (contract C5). Only
   * text fields are required.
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
 * The four backends, EXACTLY these values. Field order within each backend is
 * the order shown here and the order the form renders.
 */
export declare const BACKENDS: {
  readonly anthropic: {
    readonly id: 'anthropic';
    readonly label: 'Anthropic';
    readonly switches: {};
    readonly fields: readonly [
      {
        readonly name: 'ANTHROPIC_API_KEY';
        readonly label: 'API key';
        readonly kind: 'secret';
        readonly required: false;
        readonly hint: 'Leave empty to use the Claude Code login.';
      },
    ];
  };
  readonly bedrock: {
    readonly id: 'bedrock';
    readonly label: 'Amazon Bedrock';
    readonly switches: { readonly CLAUDE_CODE_USE_BEDROCK: '1' };
    readonly fields: readonly [
      {
        readonly name: 'AWS_REGION';
        readonly label: 'AWS region';
        readonly kind: 'text';
        readonly required: true;
        readonly hint: null;
      },
      {
        readonly name: 'AWS_PROFILE';
        readonly label: 'AWS profile';
        readonly kind: 'text';
        readonly required: false;
        readonly hint: 'Leave empty to use the default AWS credentials.';
      },
      {
        readonly name: 'AWS_BEARER_TOKEN_BEDROCK';
        readonly label: 'Bedrock API key';
        readonly kind: 'secret';
        readonly required: false;
        readonly hint: null;
      },
    ];
  };
  readonly vertex: {
    readonly id: 'vertex';
    readonly label: 'Google Vertex AI';
    readonly switches: { readonly CLAUDE_CODE_USE_VERTEX: '1' };
    readonly fields: readonly [
      {
        readonly name: 'ANTHROPIC_VERTEX_PROJECT_ID';
        readonly label: 'Google Cloud project ID';
        readonly kind: 'text';
        readonly required: true;
        readonly hint: null;
      },
      {
        readonly name: 'CLOUD_ML_REGION';
        readonly label: 'Region';
        readonly kind: 'text';
        readonly required: false;
        readonly hint: 'Leave empty for the Claude Code default region.';
      },
    ];
  };
  readonly custom: {
    readonly id: 'custom';
    readonly label: 'Custom base URL';
    readonly switches: {};
    readonly fields: readonly [
      {
        readonly name: 'ANTHROPIC_BASE_URL';
        readonly label: 'Base URL';
        readonly kind: 'text';
        readonly required: true;
        readonly hint: null;
      },
      {
        readonly name: 'ANTHROPIC_AUTH_TOKEN';
        readonly label: 'Auth token';
        readonly kind: 'secret';
        readonly required: false;
        readonly hint: null;
      },
    ];
  };
};

// ---------------------------------------------------------------------------
// 2. Protected names
// ---------------------------------------------------------------------------

/**
 * True when `key` names a protected variable, COMPARED WITHOUT REGARD TO
 * CASE (`key.toUpperCase()` against `PROTECTED_NAMES`). Windows environment
 * names are case-insensitive, so `anthropic_api_key` in a Pod's overrides
 * would reach the CLI as the API key and must be refused like the canonical
 * spelling. `''` is not protected.
 */
export declare function isProtectedName(key: string): boolean;

/**
 * The canonical `ProtectedName` that `key` spells, compared without regard to
 * case, or null when `key` is not protected.
 * `protectedNameOf('anthropic_auth_token') === 'ANTHROPIC_AUTH_TOKEN'`.
 */
export declare function protectedNameOf(key: string): ProtectedName | null;

// ---------------------------------------------------------------------------
// 3. Splitting and composing a Pod's envOverrides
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
export declare function splitEnvOverrides(
  envOverrides: Readonly<Record<string, string>>,
): SplitEnvOverrides;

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
 *      (for `'vertex'`: `CLAUDE_CODE_USE_BEDROCK`; for `'custom'`: that and
 *      `CLAUDE_CODE_USE_VERTEX`; for `'anthropic'`: those two and
 *      `ANTHROPIC_BASE_URL`; for `'bedrock'`: none). The value is kept
 *      verbatim. A later row with the same trimmed name replaces an earlier one.
 *   2. Each of `backend`'s switches, with its fixed value.
 *   3. Each of `backend`'s text fields whose value, trimmed, is not `''`,
 *      with the trimmed value.
 *
 * Protected names in raw rows are NOT dropped: they are kept so that main
 * refuses the request with INVALID_ARGUMENT (contract C4) rather than a typed
 * token being discarded without a word.
 *
 * ROUND TRIP. For overrides `o` in which no value is `''`, no key is a
 * protected name, an array index, or untrimmed, every switch name present (of any
 * backend) is valued `'1'`, and each text field of the detected backend
 * holds an already-trimmed value:
 *   `composeEnvOverrides(splitEnvOverrides(o))` deep-equals `o`.
 * And for an input `v` whose `fields` holds exactly `v.backend`'s text fields
 * (trimmed values), whose raw names are trimmed, distinct, not protected, and
 * none of them dropped by rule 1:
 *   `splitEnvOverrides(composeEnvOverrides(v))` deep-equals `v`.
 *
 * Never throws.
 */
export declare function composeEnvOverrides(input: BackendOverridesInput): Record<string, string>;

// ---------------------------------------------------------------------------
// 4. Secrets and the model
// ---------------------------------------------------------------------------

/**
 * What the form intends for one secret field.
 *   - keep:  leave whatever is stored (nothing is stored in a new Pod).
 *   - set:   store `value`. A value that trims to `''` means keep.
 *   - clear: remove the stored secret.
 */
export type SecretEdit = { kind: 'keep' } | { kind: 'set'; value: string } | { kind: 'clear' };

/**
 * The `secrets` of a `pods.update` request (contract C4): ONLY the names that
 * change.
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
export declare function composeSecretChanges(
  backend: BackendId,
  edits: Readonly<Partial<Record<ProtectedName, SecretEdit>>>,
  storedNames: readonly string[],
): Partial<Record<ProtectedName, string | null>>;

/**
 * The `secrets` of a `pods.create` request: `composeSecretChanges(backend,
 * edits, [])`, which can hold no null. `{}` when no secret is entered.
 */
export declare function composeNewPodSecrets(
  backend: BackendId,
  edits: Readonly<Partial<Record<ProtectedName, SecretEdit>>>,
): Partial<Record<ProtectedName, string>>;

/**
 * The model a Model field's text means: the trimmed text, or null when it
 * trims to `''` (the CLI default applies). `normalizeModel('  haiku ')` is
 * `'haiku'`; `normalizeModel('   ')` is null.
 */
export declare function normalizeModel(text: string): string | null;
