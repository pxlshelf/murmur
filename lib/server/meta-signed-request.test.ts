import {createHmac} from 'node:crypto';
import {describe, expect, it} from 'vitest';
import {confirmationCode, verifySignedRequest} from './meta-signed-request';

const secret = 'test-secret';
const sign = (data: object, key = secret) => {
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${createHmac('sha256', key).update(payload).digest('base64url')}.${payload}`;
};

describe('verifySignedRequest', () => {
  it("reads the user id from Meta's request", () => {
    expect(verifySignedRequest(sign({algorithm: 'HMAC-SHA256', user_id: '123', issued_at: 1}), secret)).toBe('123');
  });
  it('refuses a request signed with another secret', () => {
    expect(verifySignedRequest(sign({algorithm: 'HMAC-SHA256', user_id: '123'}, 'other'), secret)).toBeNull();
  });
  it('refuses a changed payload', () => {
    const [sig] = sign({algorithm: 'HMAC-SHA256', user_id: '123'}).split('.');
    const forged = Buffer.from(JSON.stringify({algorithm: 'HMAC-SHA256', user_id: '999'})).toString('base64url');
    expect(verifySignedRequest(`${sig}.${forged}`, secret)).toBeNull();
  });
  it('refuses garbage and a wrong algorithm', () => {
    expect(verifySignedRequest('nonsense', secret)).toBeNull();
    expect(verifySignedRequest(sign({algorithm: 'none', user_id: '123'}), secret)).toBeNull();
  });
});

describe('confirmationCode', () => {
  it('is stable for the same user', () => {
    expect(confirmationCode('123', secret)).toBe(confirmationCode('123', secret));
    expect(confirmationCode('123', secret)).not.toBe(confirmationCode('124', secret));
  });
});
