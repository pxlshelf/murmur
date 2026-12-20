import {describe, expect, it} from 'vitest';
import {assertSandbox, parseArgs} from './replay';

describe('replay arguments and the sandbox guard', () => {
  it('reads a stage and a range', () => {
    expect(parseArgs(['--stage', 'gate', '--from', '2026-12-01', '--to', '2026-12-02T12:00Z'])).toEqual({
      stage: 'gate', from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T12:00:00.000Z', allowProduction: false,
    });
    expect(() => parseArgs(['--stage', 'dedupe', '--from', '2026-12-01', '--to', '2026-12-02'])).toThrow(/--stage/);
    expect(() => parseArgs(['--stage', 'gate', '--from', 'yesterday', '--to', '2026-12-02'])).toThrow(/--from/);
    expect(() => parseArgs(['--stage', 'gate', '--from', '2026-12-02', '--to', '2026-12-01'])).toThrow(/before/);
  });

  it('runs on the local stack and murmur-dev, and anywhere else only with --allow-production', () => {
    expect(() => assertSandbox('http://127.0.0.1:54321', false)).not.toThrow();
    expect(() => assertSandbox('https://qqnceukkrfngmmypmafz.supabase.co', false)).not.toThrow();
    expect(() => assertSandbox('https://someprod.supabase.co', false)).toThrow(/--allow-production/);
    expect(() => assertSandbox('https://someprod.supabase.co', true)).not.toThrow();
  });
});
