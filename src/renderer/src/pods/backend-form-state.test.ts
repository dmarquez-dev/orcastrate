import { describe, expect, it } from 'vitest';

import { BACKEND_IDS, BACKENDS } from '@shared/pod-backend';
import {
  backendFormRequest,
  backendFormStateFrom,
  emptyBackendFormState,
  missingRequiredFields,
  type BackendFormState,
} from './backend-form-state';

describe('emptyBackendFormState', () => {
  it('starts on Anthropic with every text field of every backend empty, no secret edit and one empty row', () => {
    const state = emptyBackendFormState();

    const textNames = BACKEND_IDS.flatMap((id) =>
      BACKENDS[id].fields.filter((field) => field.kind === 'text').map((field) => field.name),
    );
    expect(textNames.length).toBeGreaterThan(0);
    expect(state.backend).toBe('anthropic');
    expect(state.fields).toEqual(Object.fromEntries(textNames.map((name) => [name, ''])));
    expect(state.secrets).toEqual({});
    expect(state.model).toBe('');
    expect(state.raw).toEqual([{ id: 0, name: '', value: '' }]);
  });
});

describe('backendFormStateFrom', () => {
  it('reads Bedrock overrides as the Bedrock backend, its region field, the model and the leftover row', () => {
    const state = backendFormStateFrom({
      envOverrides: { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2', CI: '1' },
      model: 'haiku',
    });

    expect(state.backend).toBe('bedrock');
    expect(state.fields.AWS_REGION).toBe('us-west-2');
    expect(state.model).toBe('haiku');
    expect(state.raw).toEqual([{ id: 0, name: 'CI', value: '1' }]);
    expect(state.secrets).toEqual({});
  });

  it('gives empty overrides and a null model one empty row and an empty model', () => {
    const state = backendFormStateFrom({ envOverrides: {}, model: null });

    expect(state.backend).toBe('anthropic');
    expect(state.raw).toEqual([{ id: 0, name: '', value: '' }]);
    expect(state.model).toBe('');
  });
});

describe('backendFormRequest', () => {
  it('composes a custom backend into a trimmed base URL, a null model and the set token', () => {
    const empty = emptyBackendFormState();
    const state: BackendFormState = {
      ...empty,
      backend: 'custom',
      fields: { ...empty.fields, ANTHROPIC_BASE_URL: ' http://127.0.0.1:9 ' },
      secrets: { ANTHROPIC_AUTH_TOKEN: { kind: 'set', value: 'tok' } },
      model: '',
    };

    expect(backendFormRequest(state, [])).toEqual({
      envOverrides: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' },
      model: null,
      secrets: { ANTHROPIC_AUTH_TOKEN: 'tok' },
    });
  });
});

describe('missingRequiredFields', () => {
  it('names the Bedrock region when it is only whitespace', () => {
    const empty = emptyBackendFormState();
    const state: BackendFormState = {
      ...empty,
      backend: 'bedrock',
      fields: { ...empty.fields, AWS_REGION: '   ' },
    };

    expect(missingRequiredFields(state)).toEqual(['AWS_REGION']);
  });

  it('names nothing for the Anthropic backend, which has no required field', () => {
    expect(missingRequiredFields({ ...emptyBackendFormState(), backend: 'anthropic' })).toEqual([]);
  });
});
