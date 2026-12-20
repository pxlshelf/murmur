import {describe, expect, it} from 'vitest';
import {canonicalUrl, toPostRows} from './normalise';

describe('canonicalUrl (REQ-026)', () => {
  it('drops what only says where a click came from, and nothing else', () => {
    expect(canonicalUrl('https://WWW.Example.com:443/a/b/?utm_source=x&b=2&a=1&fbclid=y#top')).toBe('https://example.com/a/b?a=1&b=2');
    expect(canonicalUrl('https://github.com/x/y/tree?ref=main')).toBe('https://github.com/x/y/tree?ref=main');
    expect(canonicalUrl('https://example.com/')).toBe('https://example.com/');
    expect(canonicalUrl('http://example.com:8080/p?utm_medium=rss')).toBe('http://example.com:8080/p');
  });
});

describe('toPostRows', () => {
  it('maps engagement and canonicalises the link', () => {
    expect(toPostRows([{
      externalId: '1', canonicalUrl: 'https://www.a.example/x/?utm_source=hn', authorHandle: 'pg', title: 't', body: null,
      publishedAt: '2026-12-20T00:00:00.000Z', language: null, engagement: {likes: 3},
    }])).toEqual([{
      external_id: '1', canonical_url: 'https://a.example/x', author_handle: 'pg', title: 't', body: null,
      published_at: '2026-12-20T00:00:00.000Z', language: null, likes: 3, comments: null, shares: null, views: null,
    }]);
  });
});
