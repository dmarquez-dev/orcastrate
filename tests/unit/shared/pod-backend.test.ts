/**
 * The shared backend module: the four backends, the protected names, and
 * splitting and composing a Pod's `envOverrides`.
 *
 * The expected tables are written out IN FULL as literals. Building them from
 * the module's own exports would compare the module to itself and stay green
 * whatever it held.
 */

import { describe, expect, it } from 'vitest';

import {
  BACKENDS,
  BACKEND_IDS,
  PROTECTED_NAMES,
  composeEnvOverrides,
  composeNewPodSecrets,
  composeSecretChanges,
  isProtectedName,
  normalizeModel,
  protectedNameOf,
  splitEnvOverrides,
} from '../../../src/shared/pod-backend';

describe('backend tables', () => {
  it('BACKEND_IDS lists the four backends in the order the form offers them', () => {
    expect(BACKEND_IDS).toEqual(['anthropic', 'bedrock', 'vertex', 'custom']);
  });

  it('PROTECTED_NAMES lists exactly the three secret variables', () => {
    expect(PROTECTED_NAMES).toEqual([
      'ANTHROPIC_API_KEY',
      'ANTHROPIC_AUTH_TOKEN',
      'AWS_BEARER_TOKEN_BEDROCK',
    ]);
  });

  it('BACKENDS holds each backend id, label, switches and fields in form order', () => {
    expect(BACKENDS).toEqual({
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
          { name: 'AWS_REGION', label: 'AWS region', kind: 'text', required: true, hint: null },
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
          { name: 'ANTHROPIC_BASE_URL', label: 'Base URL', kind: 'text', required: true, hint: null },
          {
            name: 'ANTHROPIC_AUTH_TOKEN',
            label: 'Auth token',
            kind: 'secret',
            required: false,
            hint: null,
          },
        ],
      },
    });
    // `toEqual` ignores key order, so the order of the backends is pinned too.
    expect(Object.keys(BACKENDS)).toEqual(['anthropic', 'bedrock', 'vertex', 'custom']);
  });
});

describe('round trips', () => {
  it('anthropic: overrides holding only raw variables split and compose back unchanged', () => {
    const o = { CI: '1', FOO: 'bar' };
    const s = splitEnvOverrides(o);

    expect(s).toEqual({
      backend: 'anthropic',
      fields: {},
      raw: [
        { name: 'CI', value: '1' },
        { name: 'FOO', value: 'bar' },
      ],
    });
    expect(composeEnvOverrides(s)).toEqual(o);
    expect(splitEnvOverrides(composeEnvOverrides(s))).toEqual(s);
  });

  it('bedrock: the switch, region, profile and a raw variable split and compose back unchanged', () => {
    const o = {
      CLAUDE_CODE_USE_BEDROCK: '1',
      AWS_REGION: 'us-west-2',
      AWS_PROFILE: 'work',
      CI: '1',
    };
    const s = splitEnvOverrides(o);

    expect(s).toEqual({
      backend: 'bedrock',
      fields: { AWS_REGION: 'us-west-2', AWS_PROFILE: 'work' },
      raw: [{ name: 'CI', value: '1' }],
    });
    expect(composeEnvOverrides(s)).toEqual(o);
    expect(splitEnvOverrides(composeEnvOverrides(s))).toEqual(s);
  });

  it('vertex: the switch, project, region and a raw variable split and compose back unchanged', () => {
    const o = {
      CLAUDE_CODE_USE_VERTEX: '1',
      ANTHROPIC_VERTEX_PROJECT_ID: 'my-project',
      CLOUD_ML_REGION: 'us-east5',
      CI: '1',
    };
    const s = splitEnvOverrides(o);

    expect(s).toEqual({
      backend: 'vertex',
      fields: { ANTHROPIC_VERTEX_PROJECT_ID: 'my-project', CLOUD_ML_REGION: 'us-east5' },
      raw: [{ name: 'CI', value: '1' }],
    });
    expect(composeEnvOverrides(s)).toEqual(o);
    expect(splitEnvOverrides(composeEnvOverrides(s))).toEqual(s);
  });

  it('custom: the base URL and a raw variable split and compose back unchanged', () => {
    const o = { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', CI: '1' };
    const s = splitEnvOverrides(o);

    expect(s).toEqual({
      backend: 'custom',
      fields: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' },
      raw: [{ name: 'CI', value: '1' }],
    });
    expect(composeEnvOverrides(s)).toEqual(o);
    expect(splitEnvOverrides(composeEnvOverrides(s))).toEqual(s);
  });
});

describe('splitEnvOverrides', () => {
  it('reads both the Bedrock and the Vertex switch set as bedrock', () => {
    expect(
      splitEnvOverrides({ CLAUDE_CODE_USE_VERTEX: '1', CLAUDE_CODE_USE_BEDROCK: '1' }).backend,
    ).toBe('bedrock');
  });

  it('does not select a backend by an empty switch, and returns that switch in raw', () => {
    const s = splitEnvOverrides({
      CLAUDE_CODE_USE_BEDROCK: '',
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:9',
    });

    expect(s.backend).toBe('custom');
    expect(s.raw).toEqual([{ name: 'CLAUDE_CODE_USE_BEDROCK', value: '' }]);
  });

  it('gives every text field of the detected backend, empty when the overrides lack it', () => {
    expect(splitEnvOverrides({ CLAUDE_CODE_USE_BEDROCK: '1' }).fields).toEqual({
      AWS_REGION: '',
      AWS_PROFILE: '',
    });
  });
});

describe('composeEnvOverrides', () => {
  it('keeps a raw ANTHROPIC_BASE_URL of a Bedrock Pod through a round trip', () => {
    const o = {
      CLAUDE_CODE_USE_BEDROCK: '1',
      AWS_REGION: 'eu-west-1',
      ANTHROPIC_BASE_URL: 'http://proxy',
    };

    expect(composeEnvOverrides(splitEnvOverrides(o))).toEqual(o);
  });

  it('drops an outranking selector from the raw rows, trims a name and keeps a value verbatim', () => {
    expect(
      composeEnvOverrides({
        backend: 'anthropic',
        fields: {},
        raw: [
          { name: 'CLAUDE_CODE_USE_VERTEX', value: '1' },
          { name: ' CI ', value: ' x ' },
        ],
      }),
    ).toEqual({ CI: ' x ' });
  });

  it('drops a raw row whose trimmed name is empty', () => {
    expect(
      composeEnvOverrides({
        backend: 'anthropic',
        fields: {},
        raw: [
          { name: '   ', value: 'lost' },
          { name: 'CI', value: '1' },
        ],
      }),
    ).toEqual({ CI: '1' });
  });

  it('lets a later raw row with the same trimmed name win over an earlier one', () => {
    expect(
      composeEnvOverrides({
        backend: 'anthropic',
        fields: {},
        raw: [
          { name: 'CI', value: 'first' },
          { name: ' CI', value: 'second' },
        ],
      }),
    ).toEqual({ CI: 'second' });
  });

  it('drops the outranking Bedrock switch when Vertex is chosen, so the Pod reads back as Vertex', () => {
    const composed = composeEnvOverrides({
      backend: 'vertex',
      fields: { ANTHROPIC_VERTEX_PROJECT_ID: 'p' },
      raw: [{ name: 'CLAUDE_CODE_USE_BEDROCK', value: '1' }],
    });

    expect(composed).toEqual({ CLAUDE_CODE_USE_VERTEX: '1', ANTHROPIC_VERTEX_PROJECT_ID: 'p' });
    expect(splitEnvOverrides(composed).backend).toBe('vertex');
  });
});

describe('protected names', () => {
  it('isProtectedName matches a protected name in any case and nothing else', () => {
    expect(isProtectedName('anthropic_auth_token')).toBe(true);
    expect(isProtectedName('ANTHROPIC_AUTH_TOKENS')).toBe(false);
    expect(isProtectedName('CI')).toBe(false);
  });

  it('protectedNameOf gives the canonical spelling, or null for an unprotected name', () => {
    expect(protectedNameOf('aws_bearer_token_bedrock')).toBe('AWS_BEARER_TOKEN_BEDROCK');
    expect(protectedNameOf('CI')).toBeNull();
  });
});

describe('composeSecretChanges', () => {
  it('clears a stored secret that belongs to another backend', () => {
    expect(composeSecretChanges('bedrock', {}, ['ANTHROPIC_AUTH_TOKEN'])).toEqual({
      ANTHROPIC_AUTH_TOKEN: null,
    });
  });

  it('gives the trimmed value for a set edit of the chosen backend own field', () => {
    expect(
      composeSecretChanges('custom', { ANTHROPIC_AUTH_TOKEN: { kind: 'set', value: ' tok ' } }, []),
    ).toEqual({ ANTHROPIC_AUTH_TOKEN: 'tok' });
  });

  it('gives no key for a set edit of only whitespace', () => {
    expect(
      composeSecretChanges(
        'custom',
        { ANTHROPIC_AUTH_TOKEN: { kind: 'set', value: '   ' } },
        ['ANTHROPIC_AUTH_TOKEN'],
      ),
    ).toEqual({});
  });

  it('gives null for a clear edit only when the name is stored, and no key otherwise', () => {
    const clear = { ANTHROPIC_AUTH_TOKEN: { kind: 'clear' } } as const;

    expect(composeSecretChanges('custom', clear, ['ANTHROPIC_AUTH_TOKEN'])).toEqual({
      ANTHROPIC_AUTH_TOKEN: null,
    });
    expect(composeSecretChanges('custom', clear, [])).toEqual({});
  });

  it('gives an empty object with no edits and nothing stored', () => {
    expect(composeSecretChanges('custom', {}, [])).toEqual({});
  });

  it('gives no key for a keep edit of a stored secret', () => {
    expect(
      composeSecretChanges('custom', { ANTHROPIC_AUTH_TOKEN: { kind: 'keep' } }, [
        'ANTHROPIC_AUTH_TOKEN',
      ]),
    ).toEqual({});
  });

  it('ignores an edit for a name that is not a secret field of the chosen backend', () => {
    expect(
      composeSecretChanges('custom', { ANTHROPIC_API_KEY: { kind: 'set', value: 'key' } }, []),
    ).toEqual({});
  });
});

describe('composeNewPodSecrets', () => {
  it('gives the trimmed value of a set edit, and an empty object for a keep edit', () => {
    expect(
      composeNewPodSecrets('anthropic', { ANTHROPIC_API_KEY: { kind: 'set', value: ' key ' } }),
    ).toEqual({ ANTHROPIC_API_KEY: 'key' });
    expect(composeNewPodSecrets('anthropic', { ANTHROPIC_API_KEY: { kind: 'keep' } })).toEqual({});
  });
});

describe('normalizeModel', () => {
  it('is null for whitespace and the trimmed text otherwise', () => {
    expect(normalizeModel('  ')).toBeNull();
    expect(normalizeModel(' haiku ')).toBe('haiku');
  });
});
