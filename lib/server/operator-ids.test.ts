import {describe, expect, it} from 'vitest';
import {isOperator} from './operator-ids';

describe('isOperator', () => {
  it('lets in only the listed ids', () => {
    expect(isOperator('u1', 'u0, u1')).toBe(true);
    expect(isOperator('u2', 'u0, u1')).toBe(false);
    expect(isOperator('u1', 'u11')).toBe(false);
    expect(isOperator('', ' , ')).toBe(false);
    expect(isOperator('u1', undefined)).toBe(false);
  });
});
