'use server';
import {refresh} from 'next/cache';
import {parseTopic, type TopicErrors, type TopicInput} from '@/core/domain/topic';
import {workspaces} from '@/lib/server/auth';
import {supabaseServer} from '@/lib/server/supabase';

// Each action works on the current workspace only; RLS lets any member manage its Topics (OD-17).

// `values` refills the form after a refusal: React resets a form once its action returns.
export type CreateTopicState = {errors?: TopicErrors; error?: string; created?: string; saved?: boolean; values?: TopicInput};

export async function createTopic(_prev: CreateTopicState, form: FormData): Promise<CreateTopicState> {
  const field = (name: string) => String(form.get(name) ?? '');
  const values = {kind: field('kind'), name: field('name'), keywords: field('keywords'), excludes: field('excludes'), competitors: field('competitors')};
  const parsed = parseTopic(values);
  if ('errors' in parsed) return {errors: parsed.errors, values};
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const {data: topic, error} = await supabase.from('topics').insert({workspace_id: current.id, ...parsed.topic}).select('id').single();
  if (error?.code === '23505') return {errors: {name: `There is already a Topic called ${parsed.topic.name}`}, values}; // topics_workspace_name
  if (error) return {error: `Could not save the Topic: ${error.message}`, values};
  // shortcut: Hacker News only; RSS feeds need the resolved-address check first (core/adapters/rss), Google News needs the flag readable here.
  const {error: sourceError} = await supabase.from('topic_sources').insert({workspace_id: current.id, topic_id: topic.id, source: 'hn'});
  if (sourceError) {
    // Never leave a Topic that collects nothing: take it back out, then say so.
    await supabase.from('topics').delete().eq('id', topic.id);
    return {error: `Could not add Hacker News to the Topic: ${sourceError.message}`, values};
  }
  refresh();
  return {created: parsed.topic.name};
}

/** New terms apply from the next collect; a trigger sends the Topic's matches back to be checked (T-036). */
export async function updateTopic(id: string, _prev: CreateTopicState, form: FormData): Promise<CreateTopicState> {
  const field = (name: string) => String(form.get(name) ?? '');
  const values = {kind: field('kind'), name: field('name'), keywords: field('keywords'), excludes: field('excludes'), competitors: field('competitors')};
  const parsed = parseTopic(values);
  if ('errors' in parsed) return {errors: parsed.errors, values};
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const {data, error} = await supabase.from('topics').update(parsed.topic)
    .eq('id', id).eq('workspace_id', current.id).is('deleted_at', null).select('id');
  if (error?.code === '23505') return {errors: {name: `There is already a Topic called ${parsed.topic.name}`}, values}; // topics_workspace_name
  if (error) return {error: `Could not save the Topic: ${error.message}`, values};
  if (!data.length) return {error: 'That Topic is gone: it was deleted', values};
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
