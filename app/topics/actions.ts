'use server';
import {refresh} from 'next/cache';
import {preview} from '@/core/domain/gate';
import {parseTopic, rssFeed, splitTerms, type Sources, type TopicErrors, type TopicInput} from '@/core/domain/topic';
import {workspaces} from '@/lib/server/auth';
import type {Json} from '@/core/database.types';
import {checkFeed} from '@/lib/server/feed-check';
import {supabaseServer} from '@/lib/server/supabase';

// Each action works on the current workspace only; RLS lets any member manage its Topics (OD-17).

// `values` refills the form after a refusal: React resets a form once its action returns.
export type CreateTopicState = {errors?: TopicErrors; error?: string; created?: string; saved?: boolean; values?: TopicInput};

function formValues(form: FormData): TopicInput {
  const field = (name: string) => String(form.get(name) ?? '');
  return {kind: field('kind'), name: field('name'), keywords: field('keywords'), excludes: field('excludes'), competitors: field('competitors'), hn: form.get('hn') === 'on', bluesky: form.get('bluesky') === 'on', threads: form.get('threads') === 'on', feeds: field('feeds')};
}

/** Each feed fetched once, in parallel; the first that fails says why (REQ-013). */
async function feedError(urls: string[]): Promise<string | undefined> {
  return (await Promise.all(urls.map(checkFeed))).find(e => e !== null) ?? undefined;
}

/** New source rows for a Topic: Hacker News, Bluesky and Threads (on or off), and one per feed. */
function sourceRows(workspaceId: string, topicId: string, sources: Sources) {
  return [
    {workspace_id: workspaceId, topic_id: topicId, source: 'hn', config: {}, enabled: sources.hn},
    {workspace_id: workspaceId, topic_id: topicId, source: 'bluesky', config: {}, enabled: sources.bluesky},
    {workspace_id: workspaceId, topic_id: topicId, source: 'threads', config: {}, enabled: sources.threads},
    ...sources.feeds.map(url => ({workspace_id: workspaceId, topic_id: topicId, source: 'rss', config: {url}, enabled: true})),
  ];
}

export async function createTopic(_prev: CreateTopicState, form: FormData): Promise<CreateTopicState> {
  const values = formValues(form);
  const parsed = parseTopic(values);
  if ('errors' in parsed) return {errors: parsed.errors, values};
  const bad = await feedError(parsed.sources.feeds);
  if (bad) return {errors: {feeds: bad}, values};
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const {data: topic, error} = await supabase.from('topics').insert({workspace_id: current.id, ...parsed.topic}).select('id').single();
  if (error?.code === '23505') return {errors: {name: `There is already a Topic called ${parsed.topic.name}`}, values}; // topics_workspace_name
  if (error) return {error: `Could not save the Topic: ${error.message}`, values};
  // shortcut: no Google News choice here yet; it needs the flag readable in the app.
  const {error: sourceError} = await supabase.from('topic_sources').insert(sourceRows(current.id, topic.id, parsed.sources));
  if (sourceError) {
    // Never leave a Topic that collects nothing: take it back out, then say so.
    await supabase.from('topics').delete().eq('id', topic.id);
    return {error: `Could not add the Topic's sources: ${sourceError.message}`, values};
  }
  refresh();
  return {created: parsed.topic.name};
}

/** New terms and sources apply from the next collect; a trigger sends the Topic's matches back to be checked (T-036). */
export async function updateTopic(id: string, _prev: CreateTopicState, form: FormData): Promise<CreateTopicState> {
  const values = formValues(form);
  const parsed = parseTopic(values);
  if ('errors' in parsed) return {errors: parsed.errors, values};
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const known = await supabase.from('topic_sources').select('id, source, config').eq('topic_id', id).eq('workspace_id', current.id);
  if (known.error) return {error: `Could not load the Topic's sources: ${known.error.message}`, values};
  // Each row as its source (hn, bluesky, threads) or its feed URL; Google News rows are left as they are, since the form doesn't offer them yet.
  const key = (r: {source: string; config: Json}) => (r.source === 'rss' ? rssFeed(r.config) : r.source);
  const rows = known.data.map(r => ({id: r.id, key: key(r)}))
    .filter((r): r is {id: string; key: string} => r.key !== null && r.key !== 'google_news');
  const keys = new Set(rows.map(r => r.key));
  const bad = await feedError(parsed.sources.feeds.filter(url => !keys.has(url)));
  if (bad) return {errors: {feeds: bad}, values};
  const {data, error} = await supabase.from('topics').update(parsed.topic)
    .eq('id', id).eq('workspace_id', current.id).is('deleted_at', null).select('id');
  if (error?.code === '23505') return {errors: {name: `There is already a Topic called ${parsed.topic.name}`}, values}; // topics_workspace_name
  if (error) return {error: `Could not save the Topic: ${error.message}`, values};
  if (!data.length) return {error: 'That Topic is gone: it was deleted', values};
  // Members may change only config and enabled on a source row (grant), so: add the new rows, then switch the rest on or off.
  // A feed taken off is switched off, not deleted, so its cursor stays. Saving again finishes a save that stopped half way.
  const wanted = (k: string) => (k === 'hn' ? parsed.sources.hn : k === 'bluesky' ? parsed.sources.bluesky : k === 'threads' ? parsed.sources.threads : parsed.sources.feeds.includes(k));
  const added = sourceRows(current.id, id, parsed.sources).filter(r => !keys.has(key(r) ?? ''));
  const steps = await Promise.all([
    added.length ? supabase.from('topic_sources').insert(added) : null,
    supabase.from('topic_sources').update({enabled: true}).in('id', rows.filter(r => wanted(r.key)).map(r => r.id)),
    supabase.from('topic_sources').update({enabled: false}).in('id', rows.filter(r => !wanted(r.key)).map(r => r.id)),
  ]);
  const sourceError = steps.find(r => r?.error)?.error;
  if (sourceError) return {error: `Saved the terms, but not the sources: ${sourceError.message}. Save again to finish`, values};
  refresh();
  return {saved: true, values};
}

/** Soft delete: collect, process and the inbox skip it; the row stays for a restore (OD-17). */
export async function deleteTopic(id: string): Promise<void> {
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const {data, error} = await supabase.from('topics').update({deleted_at: new Date().toISOString()})
    .eq('id', id).eq('workspace_id', current.id).is('deleted_at', null).select('id');
  if (error) throw new Error(`Could not delete the Topic: ${error.message}`);
  if (!data.length) throw new Error('That Topic is already gone');
  refresh();
}

export type Preview = {error: string} | {matched: number; total: number; examples: string[]};

/** Tries the typed terms on the last 7 days of posts this workspace can see (REQ-012). Saves nothing. */
export async function previewTopic(form: FormData): Promise<Preview> {
  const terms = (name: string) => splitTerms(String(form.get(name) ?? ''));
  const topic = {keywords: terms('keywords'), excludes: terms('excludes'), competitors: terms('competitors')};
  if (!topic.keywords.length) return {error: 'Add a keyword to preview'};
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const {data, error} = await supabase.rpc('preview_posts', {ws: current.id});
  if (error) return {error: `Could not load recent posts: ${error.message}`};
  const {matched, examples} = preview(topic, data);
  return {matched, total: data.length, examples: examples.map(p => p.title || p.body?.slice(0, 120) || 'Untitled post')};
}
