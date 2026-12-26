// TST-195: the gate's rules.
import {describe, expect, it} from 'vitest';
import {gate, preview} from './gate';

const topic = {keywords: ['supabase', 'row level security', 'next.js'], excludes: ['hiring'], competitors: ['Neon', 'c++']};
const post = (title: string | null, body: string | null = null) => ({title, body});

describe('gate (TST-195)', () => {
  it('ignores case and accents', () => {
    expect(gate(topic, post('SupaBase is down'))).toEqual({term: 'supabase', kind: 'keyword', inTitle: true});
    expect(gate({...topic, keywords: ['café']}, post('Best CAFE in town'))).toMatchObject({term: 'café'});
  });

  it('matches whole words only', () => {
    expect(gate(topic, post('supabased stack'))).toBeNull();
    expect(gate(topic, post('neonlights'))).toBeNull();
    expect(gate(topic, post('Moving to Next.js 16'))).toMatchObject({term: 'next.js'});
    expect(gate(topic, post('nextxjs'))).toBeNull(); // the dot is a dot, not "any character"
    expect(gate(topic, post('Why C++ still wins'))).toMatchObject({term: 'c++', kind: 'competitor'});
    expect(gate(topic, post('supabase, finally'))).not.toBeNull();
  });

  it('matches a phrase across any spaces, but not its words apart', () => {
    expect(gate(topic, post(null, 'turn on row\n  level   security first'))).toEqual({term: 'row level security', kind: 'keyword', inTitle: false});
    expect(gate(topic, post('row security at a level'))).toBeNull();
  });

  it('an exclude term anywhere keeps the post out', () => {
    expect(gate(topic, post('Supabase is hiring'))).toBeNull();
    expect(gate(topic, post('Supabase launch', 'We are HIRING too'))).toBeNull();
  });

  it('prefers a keyword in the title, then in the body, then a competitor', () => {
    expect(gate(topic, post('Neon vs Supabase'))).toEqual({term: 'supabase', kind: 'keyword', inTitle: true});
    expect(gate(topic, post('Neon pricing', 'compared with supabase'))).toEqual({term: 'supabase', kind: 'keyword', inTitle: false});
    expect(gate(topic, post('Neon pricing'))).toEqual({term: 'Neon', kind: 'competitor', inTitle: true});
  });

  it('nothing matches a topic without terms, or a post without text; blank terms are ignored', () => {
    expect(gate({keywords: [], excludes: [], competitors: []}, post('supabase'))).toBeNull();
    expect(gate(topic, post(null, null))).toBeNull();
    expect(gate({keywords: ['  '], excludes: [' '], competitors: []}, post('anything'))).toBeNull();
  });
});

describe('preview (REQ-012)', () => {
  it('counts what the terms let in and keeps the first few in order', () => {
    const posts = ['Supabase auth', 'hiring: supabase dev', 'Neon branching', 'unrelated', 'supabase again'].map((title) => ({title, body: null}));
    const r = preview({keywords: ['supabase'], excludes: ['hiring'], competitors: ['neon']}, posts, 2);
    expect(r.matched).toBe(3);
    expect(r.examples.map((p) => p.title)).toEqual(['Supabase auth', 'Neon branching']);
  });
});
