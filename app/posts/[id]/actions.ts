'use server';
import {refresh} from 'next/cache';
import {supabaseServer} from '@/lib/server/supabase';

export type Vote = 'useful' | 'not_useful';

/** REQ-043: the caller's one current vote on a topic post; set_feedback ties it to the current score. */
export async function vote(topicPostId: string, value: Vote): Promise<void> {
  const supabase = await supabaseServer();
  const {data, error} = await supabase.rpc('set_feedback', {p_topic_post: topicPostId, p_value: value});
  if (error) throw new Error(`Could not save your feedback: ${error.message}`);
  if (data !== 1) throw new Error('That post is no longer in your workspace');
  refresh();
}
