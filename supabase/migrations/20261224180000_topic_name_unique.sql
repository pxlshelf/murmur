-- T-029: one live Topic per name in a workspace (case ignored). Stops a repeated form submit from
-- saving the same Topic twice, which would collect and match every post twice.
create unique index topics_workspace_name on public.topics (workspace_id, lower(name)) where deleted_at is null;
