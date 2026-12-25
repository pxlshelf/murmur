-- T-036: editing a Topic (REQ-010). New terms apply to posts collected from now on; the Topic's
-- existing matches go back to the score step, which re-runs the gate with the new terms: a match
-- that still fits is re-scored (a kind change moves its weights), one that doesn't is unmatched
-- and leaves the inbox. Editing back brings unmatched ones back the same way.

alter table public.topic_posts drop constraint topic_posts_stage_check;
alter table public.topic_posts add constraint topic_posts_stage_check
  check (stage in ('matched', 'labelling', 'scored', 'explaining', 'done', 'unmatched'));

-- The score step's other outcome: the gate no longer lets the post into its Topic.
create function public.unmatch_topic_posts(p_ids uuid[]) returns int
language sql set search_path = '' as $$
  with done as (
    update public.topic_posts set stage = 'unmatched', status = 'done', bucket = null, score_total = null
    where id = any (p_ids) and stage = 'matched'
    returning 1
  )
  select count(*)::int from done
$$;
revoke execute on function public.unmatch_topic_posts(uuid[]) from public, anon, authenticated;
grant execute on function public.unmatch_topic_posts(uuid[]) to service_role;

-- Members may edit Topics but not the work queue, so the trigger runs as its owner. It touches
-- only the edited Topic's rows, and only when what the gate or the weights read changed.
create function public.requeue_edited_topic() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.topic_posts set stage = 'matched', status = 'ready', next_attempt_at = now(), attempts = 0
  where topic_id = new.id and stage in ('scored', 'unmatched');
  return null;
end;
$$;
revoke execute on function public.requeue_edited_topic() from public, anon, authenticated;
create trigger topics_requeue_on_edit after update of kind, keywords, excludes, competitors on public.topics
  for each row when (old.kind is distinct from new.kind or old.keywords is distinct from new.keywords
    or old.excludes is distinct from new.excludes or old.competitors is distinct from new.competitors)
  execute function public.requeue_edited_topic();
