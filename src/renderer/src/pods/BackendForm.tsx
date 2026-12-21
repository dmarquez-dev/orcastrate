import type { JSX } from 'react';

import {
  BACKEND_IDS,
  BACKENDS,
  protectedNameOf,
  type BackendField,
  type ProtectedName,
  type SecretEdit,
} from '@shared/pod-backend';
import a11y from '../shell/a11y.module.css';
import {
  BACKEND_FORM_COPY,
  backendDefinitionOf,
  clearSecretName,
  keepSecretName,
  replaceSecretName,
  type BackendFormState,
  type EnvRowState,
} from './backend-form-state';
import styles from './BackendForm.module.css';

/**
 * A controlled, presentational form section: the backend choice, the chosen
 * backend's fields, the Model field and the other-variables rows. It holds no
 * state beyond what `value` carries, fetches nothing and reaches no state
 * hook; every change is reported through `onChange` as a whole new state.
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

export function BackendForm(props: BackendFormProps): JSX.Element {
  const { value } = props;
  const fields = backendDefinitionOf(value.backend).fields;

  return (
    <div className={styles.section}>
      <BackendChoice {...props} />
      {fields.map((field) =>
        field.kind === 'text' ? (
          <TextField field={field} key={field.name} {...props} />
        ) : (
          <SecretField field={field} key={field.name} {...props} />
        ),
      )}
      <ModelField {...props} />
      <RawRows {...props} />
    </div>
  );
}

function BackendChoice({ idPrefix, value, onChange, disabled }: BackendFormProps): JSX.Element {
  return (
    <fieldset className={styles.backends} disabled={disabled}>
      <legend className={styles.label}>{BACKEND_FORM_COPY.backendLegend}</legend>
      {BACKEND_IDS.map((id) => (
        <label className={styles.backend} key={id}>
          <input
            checked={value.backend === id}
            disabled={disabled}
            name={`${idPrefix}-backend`}
            onChange={() => {
              onChange({ ...value, backend: id });
            }}
            type="radio"
            value={id}
          />
          <span>{BACKENDS[id].label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** The one line under a field, tied to its control by `aria-describedby`. */
function Hint({ id, text }: { id: string; text: string | null }): JSX.Element | null {
  if (text === null) return null;
  return (
    <p className={styles.hint} id={id}>
      {text}
    </p>
  );
}

interface FieldProps extends BackendFormProps {
  field: BackendField;
}

function TextField({ field, idPrefix, value, onChange, disabled }: FieldProps): JSX.Element {
  const inputId = `${idPrefix}-field-${field.name}`;
  const hintId = `${inputId}-hint`;
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={inputId}>
        {field.label}
      </label>
      <input
        aria-describedby={field.hint === null ? undefined : hintId}
        aria-required={field.required ? 'true' : undefined}
        className={styles.input}
        disabled={disabled}
        id={inputId}
        onChange={(event) => {
          onChange({ ...value, fields: { ...value.fields, [field.name]: event.target.value } });
        }}
        type="text"
        value={value.fields[field.name] ?? ''}
      />
      <Hint id={hintId} text={field.hint} />
    </div>
  );
}

function secretNameOf(field: BackendField): ProtectedName {
  const name = protectedNameOf(field.name);
  if (name === null) throw new Error(`Secret field ${field.name} is not a protected name`);
  return name;
}

/**
 * A secret field. A stored secret that is kept shows that it is set and never
 * its value; one being cleared says so; otherwise a password input, which for
 * a stored secret is a replacement that Keep abandons.
 */
function SecretField({ field, idPrefix, value, onChange, storedSecretNames, disabled }: FieldProps): JSX.Element {
  const name = secretNameOf(field);
  const edit = value.secrets[name];
  const stored = storedSecretNames.includes(name);
  const inputId = `${idPrefix}-field-${field.name}`;
  const hintId = `${inputId}-hint`;

  function report(next: SecretEdit): void {
    onChange({ ...value, secrets: { ...value.secrets, [name]: next } });
  }

  const keepButton = (
    <button
      className={styles.button}
      disabled={disabled}
      onClick={() => {
        report({ kind: 'keep' });
      }}
      type="button"
    >
      {keepSecretName(field.label)}
    </button>
  );

  if (stored && edit?.kind !== 'set') {
    const clearing = edit?.kind === 'clear';
    return (
      <div className={styles.field}>
        <span className={styles.label}>{field.label}</span>
        <div className={styles.secretRow}>
          <span className={styles.secretStatus}>
            {clearing ? BACKEND_FORM_COPY.secretWillClear : BACKEND_FORM_COPY.secretStored}
          </span>
          {clearing ? (
            keepButton
          ) : (
            <>
              <button
                className={styles.button}
                disabled={disabled}
                onClick={() => {
                  report({ kind: 'set', value: '' });
                }}
                type="button"
              >
                {replaceSecretName(field.label)}
              </button>
              <button
                className={styles.button}
                disabled={disabled}
                onClick={() => {
                  report({ kind: 'clear' });
                }}
                type="button"
              >
                {clearSecretName(field.label)}
              </button>
            </>
          )}
        </div>
        <Hint id={hintId} text={field.hint} />
      </div>
    );
  }

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={inputId}>
        {field.label}
      </label>
      <div className={styles.secretRow}>
        <input
          aria-describedby={field.hint === null ? undefined : hintId}
          autoComplete="off"
          className={styles.input}
          disabled={disabled}
          id={inputId}
          onChange={(event) => {
            report({ kind: 'set', value: event.target.value });
          }}
          type="password"
          value={edit?.kind === 'set' ? edit.value : ''}
        />
        {stored ? keepButton : null}
      </div>
      <Hint id={hintId} text={field.hint} />
    </div>
  );
}

function ModelField({ idPrefix, value, onChange, disabled }: BackendFormProps): JSX.Element {
  const inputId = `${idPrefix}-model`;
  const hintId = `${inputId}-hint`;
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={inputId}>
        {BACKEND_FORM_COPY.modelLabel}
      </label>
      <input
        aria-describedby={hintId}
        className={styles.input}
        disabled={disabled}
        id={inputId}
        onChange={(event) => {
          onChange({ ...value, model: event.target.value });
        }}
        type="text"
        value={value.model}
      />
      <Hint id={hintId} text={BACKEND_FORM_COPY.modelHint} />
    </div>
  );
}

/** One more than the greatest row id, or 0 when there is no row. */
function nextRowId(rows: readonly EnvRowState[]): number {
  return rows.reduce((greatest, row) => Math.max(greatest, row.id + 1), 0);
}

function RawRows({ idPrefix, value, onChange, disabled }: BackendFormProps): JSX.Element {
  const headingId = `${idPrefix}-env-label`;

  function updateRow(id: number, patch: Partial<EnvRowState>): void {
    onChange({ ...value, raw: value.raw.map((row) => (row.id === id ? { ...row, ...patch } : row)) });
  }

  return (
    <div aria-labelledby={headingId} className={styles.field} role="group">
      <span className={styles.label} id={headingId}>
        {BACKEND_FORM_COPY.rawHeading}
      </span>
      {value.raw.map((row, index) => {
        const nameId = `${idPrefix}-env-key-${String(row.id)}`;
        const valueId = `${idPrefix}-env-value-${String(row.id)}`;
        return (
          <div className={styles.envRow} key={row.id}>
            <label className={a11y.srOnly} htmlFor={nameId}>
              {`Variable ${String(index + 1)} name`}
            </label>
            <input
              className={styles.input}
              disabled={disabled}
              id={nameId}
              onChange={(event) => {
                updateRow(row.id, { name: event.target.value });
              }}
              placeholder="NAME"
              type="text"
              value={row.name}
            />
            <label className={a11y.srOnly} htmlFor={valueId}>
              {`Variable ${String(index + 1)} value`}
            </label>
            <input
              className={styles.input}
              disabled={disabled}
              id={valueId}
              onChange={(event) => {
                updateRow(row.id, { value: event.target.value });
              }}
              placeholder="value"
              type="text"
              value={row.value}
            />
            <button
              aria-label={`Remove variable ${String(index + 1)}`}
              className={`${styles.button} ${styles.buttonSmall}`}
              disabled={disabled}
              onClick={() => {
                onChange({ ...value, raw: value.raw.filter((r) => r.id !== row.id) });
              }}
              type="button"
            >
              <span aria-hidden="true">&minus;</span>
            </button>
          </div>
        );
      })}
      <button
        className={`${styles.button} ${styles.buttonSmall}`}
        disabled={disabled}
        onClick={() => {
          onChange({
            ...value,
            raw: [...value.raw, { id: nextRowId(value.raw), name: '', value: '' }],
          });
        }}
        type="button"
      >
        Add variable
      </button>
    </div>
  );
}
