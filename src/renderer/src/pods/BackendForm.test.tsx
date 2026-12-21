// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BACKEND_IDS, PROTECTED_NAMES, type BackendId } from '@shared/pod-backend';
import { BackendForm } from './BackendForm';
import { emptyBackendFormState, type BackendFormState } from './backend-form-state';

// Imported for its `afterEach(cleanup)` side effect (`vitest.config.ts` sets
// `globals: false`, so RTL never installs its own).
import '../test-utils';

function stateFor(backend: BackendId, overrides: Partial<BackendFormState> = {}): BackendFormState {
  return { ...emptyBackendFormState(), backend, ...overrides };
}

function formElement(
  value: BackendFormState,
  onChange: (next: BackendFormState) => void,
  storedSecretNames: readonly string[] = [],
  disabled = false,
) {
  return (
    <BackendForm
      disabled={disabled}
      idPrefix="test"
      onChange={onChange}
      storedSecretNames={storedSecretNames}
      value={value}
    />
  );
}

function renderForm(
  value: BackendFormState,
  storedSecretNames: readonly string[] = [],
  disabled = false,
) {
  const onChange = vi.fn<(next: BackendFormState) => void>();
  const result = render(formElement(value, onChange, storedSecretNames, disabled));
  return { ...result, onChange };
}

/** The one state `onChange` reported. */
function reported(onChange: ReturnType<typeof vi.fn<(next: BackendFormState) => void>>) {
  expect(onChange).toHaveBeenCalledTimes(1);
  const next = onChange.mock.calls[0]?.[0];
  if (next === undefined) throw new Error('onChange was called without a state');
  return next;
}

describe('BackendForm backend choice', () => {
  it('offers the four backends as native radios in a fieldset legended Backend, in order', () => {
    renderForm(stateFor('anthropic'));

    const group = screen.getByRole('group', { name: 'Backend' });
    expect(group.tagName).toBe('FIELDSET');
    expect(group.querySelector('legend')?.textContent).toBe('Backend');

    const radios = within(group).getAllByRole('radio');
    const labels = ['Anthropic', 'Amazon Bedrock', 'Google Vertex AI', 'Custom base URL'];
    expect(radios).toHaveLength(labels.length);
    labels.forEach((label, index) => {
      const radio = radios[index];
      if (radio === undefined) throw new Error(`backend radio ${String(index)} is missing`);
      expect(radio, `radio ${String(index)}`).toBe(within(group).getByRole('radio', { name: label }));
      expect(radio.tagName).toBe('INPUT');
      expect(radio.getAttribute('type')).toBe('radio');
    });
    expect(within(group).getByRole<HTMLInputElement>('radio', { name: 'Anthropic' }).checked).toBe(
      true,
    );
  });

  it('reports the chosen backend and keeps every typed field when a radio is picked', () => {
    const value = stateFor('anthropic', { model: 'opus' });
    const { onChange } = renderForm(value);

    fireEvent.click(screen.getByRole('radio', { name: 'Amazon Bedrock' }));

    expect(reported(onChange)).toEqual({ ...value, backend: 'bedrock' });
  });
});

describe('BackendForm fields', () => {
  it('shows the Bedrock fields and not the Anthropic or custom ones when Bedrock is chosen', () => {
    const { rerender } = renderForm(stateFor('bedrock'));

    expect(screen.getByLabelText('AWS region')).toBeDefined();
    expect(screen.getByLabelText('AWS profile')).toBeDefined();
    expect(screen.getByLabelText('Bedrock API key')).toBeDefined();
    expect(screen.queryByLabelText('API key')).toBeNull();
    expect(screen.queryByLabelText('Base URL')).toBeNull();

    // Positive control for the two absences above: the same queries find the
    // fields when their own backends are chosen.
    rerender(formElement(stateFor('anthropic'), vi.fn()));
    expect(screen.getByLabelText('API key')).toBeDefined();
    rerender(formElement(stateFor('custom'), vi.fn()));
    expect(screen.getByLabelText('Base URL')).toBeDefined();
  });

  it('marks a required text field aria-required and reports what is typed into it', () => {
    const value = stateFor('bedrock');
    const { onChange } = renderForm(value);

    const region = screen.getByLabelText('AWS region');
    expect(region.getAttribute('aria-required')).toBe('true');
    expect(screen.getByLabelText('AWS profile').getAttribute('aria-required')).toBeNull();

    fireEvent.change(region, { target: { value: 'us-west-2' } });
    const next = reported(onChange);
    expect(next.fields.AWS_REGION).toBe('us-west-2');
    expect(next).toEqual({ ...value, fields: { ...value.fields, AWS_REGION: 'us-west-2' } });
  });

  it('labels the Model field, shows its hint, and reports what is typed', () => {
    const value = stateFor('anthropic');
    const { onChange } = renderForm(value);

    const model = screen.getByLabelText('Model');
    expect(screen.getByText('Leave empty to use the Claude Code default model.')).toBeDefined();
    fireEvent.change(model, { target: { value: 'haiku' } });
    expect(reported(onChange)).toEqual({ ...value, model: 'haiku' });
  });
});

describe('BackendForm secret fields', () => {
  it('renders an unstored secret as a password input', () => {
    renderForm(stateFor('custom'));

    const token = screen.getByLabelText<HTMLInputElement>('Auth token');
    expect(token.tagName).toBe('INPUT');
    expect(token.type).toBe('password');
  });

  it('shows a stored secret as set, with no input, and offers Replace and Clear', () => {
    renderForm(stateFor('custom'), ['ANTHROPIC_AUTH_TOKEN']);

    expect(screen.queryByLabelText('Auth token')).toBeNull();
    expect(screen.getByText('Set. The value is not shown.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Replace Auth token' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Clear Auth token' })).toBeDefined();
  });

  it('reports a clear edit on Clear, and shows the will-clear status and Keep for it', () => {
    const stored = ['ANTHROPIC_AUTH_TOKEN'];
    const { onChange, rerender } = renderForm(stateFor('custom'), stored);

    fireEvent.click(screen.getByRole('button', { name: 'Clear Auth token' }));
    const next = reported(onChange);
    expect(next.secrets.ANTHROPIC_AUTH_TOKEN).toEqual({ kind: 'clear' });

    rerender(formElement(next, vi.fn(), stored));
    expect(screen.getByText('Will be cleared when you save.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Keep Auth token' })).toBeDefined();
    expect(screen.queryByLabelText('Auth token')).toBeNull();
  });

  it('reports an empty set edit on Replace, and shows a password input and Keep for it', () => {
    const stored = ['ANTHROPIC_AUTH_TOKEN'];
    const { onChange, rerender } = renderForm(stateFor('custom'), stored);

    fireEvent.click(screen.getByRole('button', { name: 'Replace Auth token' }));
    const next = reported(onChange);
    expect(next.secrets.ANTHROPIC_AUTH_TOKEN).toEqual({ kind: 'set', value: '' });

    rerender(formElement(next, vi.fn(), stored));
    const token = screen.getByLabelText<HTMLInputElement>('Auth token');
    expect(token.type).toBe('password');
    expect(screen.getByRole('button', { name: 'Keep Auth token' })).toBeDefined();
  });

  it('reports a keep edit when Keep is pressed on a cleared secret', () => {
    const stored = ['ANTHROPIC_AUTH_TOKEN'];
    const { onChange } = renderForm(
      stateFor('custom', { secrets: { ANTHROPIC_AUTH_TOKEN: { kind: 'clear' } } }),
      stored,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Keep Auth token' }));
    expect(reported(onChange).secrets.ANTHROPIC_AUTH_TOKEN).toEqual({ kind: 'keep' });
  });
});

describe('BackendForm raw rows', () => {
  it('heads the raw rows group with the other-variables heading and keeps the row labels', () => {
    renderForm(stateFor('anthropic'));

    const group = screen.getByRole('group', { name: 'Other environment variables (optional)' });
    expect(within(group).getByLabelText('Variable 1 name')).toBeDefined();
    expect(within(group).getByLabelText('Variable 1 value')).toBeDefined();
    expect(within(group).getByRole('button', { name: 'Remove variable 1' })).toBeDefined();
    expect(within(group).getByRole('button', { name: 'Add variable' })).toBeDefined();
  });

  it('gives an added row an id one more than the greatest id present', () => {
    const value = stateFor('anthropic', {
      raw: [
        { id: 7, name: 'A', value: '1' },
        { id: 3, name: 'B', value: '2' },
      ],
    });
    const { onChange } = renderForm(value);

    fireEvent.click(screen.getByRole('button', { name: 'Add variable' }));
    expect(reported(onChange).raw).toEqual([...value.raw, { id: 8, name: '', value: '' }]);
  });
});

describe('BackendForm accessibility floor', () => {
  const variants: { title: string; stored: readonly string[]; set: boolean }[] = [
    { title: 'nothing stored', stored: [], set: false },
    { title: 'every secret stored', stored: PROTECTED_NAMES, set: false },
    { title: 'every stored secret being replaced', stored: PROTECTED_NAMES, set: true },
  ];

  for (const variant of variants) {
    it(`names every textbox, radio and button for each backend (${variant.title})`, () => {
      for (const backend of BACKEND_IDS) {
        const secrets: BackendFormState['secrets'] = {};
        if (variant.set) {
          for (const name of PROTECTED_NAMES) secrets[name] = { kind: 'set', value: '' };
        }
        const { unmount } = renderForm(stateFor(backend, { secrets }), variant.stored);

        // Each backend renders four radios, Model and one row's two textboxes,
        // and at least the row's Remove and the Add variable buttons.
        expect(screen.getAllByRole('radio'), backend).toHaveLength(4);
        expect(screen.getAllByRole('textbox').length, backend).toBeGreaterThanOrEqual(3);
        expect(screen.getAllByRole('button').length, backend).toBeGreaterThanOrEqual(2);
        for (const role of ['textbox', 'radio', 'button'] as const) {
          const all = screen.queryAllByRole(role);
          const named = screen.queryAllByRole(role, { name: /\S/ });
          expect(named, `${backend} ${role}`).toEqual(all);
        }
        unmount();
      }
    });
  }

  it('disables every control while disabled', () => {
    renderForm(stateFor('custom'), ['ANTHROPIC_AUTH_TOKEN'], true);

    const controls = [
      ...screen.getAllByRole('radio'),
      ...screen.getAllByRole('textbox'),
      ...screen.getAllByRole('button'),
    ];
    expect(controls.length).toBeGreaterThan(0);
    for (const control of controls) {
      expect(control, control.outerHTML).toHaveProperty('disabled', true);
    }
  });
});
