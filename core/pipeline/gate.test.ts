// The gate step: which Topics may see a post, then the rules (core/domain/gate.ts).
import {describe, expect, it} from 'vitest';
import {matchBatch, type TopicToGate} from './gate';

const topic = (id: string, sources: TopicToGate['topic_sources'], excludes: string[] = []): TopicToGate =>
  ({id, workspace_id: `w-${id}`, keywords: ['supabase'], excludes, competitors: [], topic_sources: sources});
const blog = {source: 'rss', config: {url: 'https://supabase.com/rss.xml'}, enabled: true};
const hn = {source: 'hn', config: {}, enabled: true};

describe('matchBatch', () => {
  it('a post enters each Topic that collects from its source and passes the gate', () => {
    const posts = [
      {id: 'p1', source: 'hn', title: 'Supabase raises', body: null, feed: 'search:supabase'},
      {id: 'p2', source: 'hn', title: 'Unrelated', body: null, feed: 'search:supabase'},
    ];
    const topics = [topic('a', [hn]), topic('b', [hn], ['raises']), topic('c', [blog]), topic('d', [{...hn, enabled: false}])];
    expect(matchBatch(posts, topics)).toEqual([{post_id: 'p1', topic_id: 'a', workspace_id: 'w-a'}]);
  });

  it('an RSS post enters only Topics that read the feed it came from', () => {
    const post = {id: 'p', source: 'rss', title: 'Supabase news', body: null, feed: 'https://supabase.com/rss.xml'};
    const other = {source: 'rss', config: {url: 'https://other.example/feed'}, enabled: true};
    const broken = {source: 'rss', config: {}, enabled: true};
    expect(matchBatch([post], [topic('a', [blog]), topic('b', [other, broken])]).map((m) => m.topic_id)).toEqual(['a']);
    expect(matchBatch([{...post, feed: null}], [topic('a', [blog])])).toEqual([]);
  });
});
