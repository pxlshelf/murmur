import {describe, expect, it} from 'vitest';
import {health} from './health';

const now = Date.parse('2026-12-21T12:00:00Z');

describe('health (TST-070)', () => {
  it('is down when the database does not answer', () => expect(health(false, '2026-12-21T11:59:00Z', now)).toBe('down'));
  it('is ok when the watchdog finished within 15 minutes', () => expect(health(true, '2026-12-21T11:45:00Z', now)).toBe('ok'));
  it('is degraded when the watchdog is silent or never ran', () => {
    expect(health(true, '2026-12-21T11:44:59Z', now)).toBe('degraded');
    expect(health(true, null, now)).toBe('degraded');
  });
});
