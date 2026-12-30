// TST-198, validation part: the REQ-010 limits and the FEAT-003 edge cases.
import {describe, expect, it} from 'vitest';
import {parseTopic, splitTerms} from './topic';

const ok = {kind: 'brand', name: 'Supabase', keywords: 'supabase', excludes: '', competitors: '', hn: true, bluesky: false, threads: false, feeds: ''};
const errors = (input: Partial<typeof ok>) => {
  const r = parseTopic({...ok, ...input});
  return 'errors' in r ? r.errors : {};
};

describe('Topic validation (TST-198)', () => {
  it('splits on commas and new lines, trims, and drops blanks and repeats (case and accents ignored)', () => {
    expect(splitTerms(' Supabase, supabase ,\n row  level security,, SUPABASE, café, cafe')).toEqual(['Supabase', 'row level security', 'café']);
  });

  it('accepts a valid Topic', () => {
    expect(parseTopic({...ok, competitors: 'Neon, Firebase'})).toEqual({topic: {kind: 'brand', name: 'Supabase', keywords: ['supabase'], excludes: [], competitors: ['Neon', 'Firebase']}, sources: {hn: true, bluesky: false, threads: false, feeds: []}});
  });

  it('checks the name, kind and term limits', () => {
    expect(errors({name: '  '}).name).toBeDefined();
    expect(errors({name: 'x'.repeat(81)}).name).toBeDefined();
    expect(errors({name: 'x'.repeat(80)}).name).toBeUndefined();
    expect(errors({kind: 'spam'}).kind).toBeDefined();
    expect(errors({keywords: ' , '}).keywords).toBe('Add at least one keyword');
    expect(errors({keywords: Array.from({length: 21}, (_, i) => `k${i}`).join(',')}).keywords).toBe('Use at most 20');
    expect(errors({excludes: Array.from({length: 51}, (_, i) => `e${i}`).join(',')}).excludes).toBe('Use at most 50');
    expect(errors({competitors: Array.from({length: 21}, (_, i) => `c${i}`).join(',')}).competitors).toBe('Use at most 20');
    expect(errors({keywords: 'x'.repeat(101)}).keywords).toContain('over 100 characters');
  });

  it('refuses a keyword that is also an exclude word', () => {
    expect(errors({keywords: 'Supabase, postgres', excludes: 'SUPABASE'}).keywords).toContain('also an exclude word');
  });

  it('takes feed URLs with commas or spaces between them, repeats dropped (REQ-013)', () => {
    const r = parseTopic({...ok, hn: false, feeds: ' https://Supabase.com/rss.xml,\nhttps://supabase.com/rss.xml  http://example.com/feed '});
    expect('sources' in r && r.sources).toEqual({hn: false, bluesky: false, threads: false, feeds: ['https://supabase.com/rss.xml', 'http://example.com/feed']});
  });

  it('refuses a feed that is not http(s), more than 10 feeds, and a Topic with no source', () => {
    expect(errors({feeds: 'supabase.com/rss'}).feeds).toContain('isn\'t a web address');
    expect(errors({feeds: 'javascript:alert(1)'}).feeds).toContain('isn\'t a web address');
    expect(errors({feeds: Array.from({length: 11}, (_, i) => `https://e.com/${i}`).join(' ')}).feeds).toBe('Use at most 10 feeds');
    expect(errors({hn: false}).feeds).toContain('collects nothing');
    expect(parseTopic({...ok, hn: false, bluesky: true})).toMatchObject({sources: {hn: false, bluesky: true, feeds: []}});
    expect(parseTopic({...ok, hn: false, threads: true})).toMatchObject({sources: {hn: false, threads: true, feeds: []}});
  });
});
