'use client';
import {useActionState, useState, useTransition} from 'react';
import {topicKindLabel} from '@/components/murmur/meaning';
import {Button} from '@/components/quartz/ui/button';
import {Checkbox} from '@/components/quartz/ui/checkbox';
import {Dialog, DialogAction, DialogBody, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from '@/components/quartz/ui/dialog';
import {Field, FieldDescription, FieldError, FieldLabel, Form, FormActions, FormStatus} from '@/components/quartz/ui/field';
import {Input} from '@/components/quartz/ui/input';
import {NativeSelect, NativeSelectOption} from '@/components/quartz/ui/select';
import {TableRowActions, TableRowActionsItem, TableRowActionsMenu} from '@/components/quartz/ui/table';
import {topicKinds, type TopicInput} from '@/core/domain/topic';
import {createTopic, deleteTopic, previewTopic, updateTopic, type CreateTopicState, type Preview} from './actions';

/** Creates a Topic, or with `edit` saves changes to one (its current values fill the fields). */
export function TopicForm({edit}: {edit?: {id: string; values: TopicInput}}) {
  const [state, action, pending] = useActionState<CreateTopicState, FormData>(edit ? updateTopic.bind(null, edit.id) : createTopic, {});
  const v = state.values ?? edit?.values;
  // A new key per answer remounts the fields, so a refused form shows what was typed.
  return (
    <Form key={JSON.stringify(state)} action={action} pending={pending} errors={state.errors}>
      <Field name="name">
        <FieldLabel>Name</FieldLabel>
        <Input name="name" defaultValue={v?.name} placeholder="Supabase" autoComplete="off" required />
        <FieldError />
      </Field>
      <Field name="kind">
        <FieldLabel>Kind</FieldLabel>
        <NativeSelect name="kind" defaultValue={v?.kind ?? 'brand'}>
          {topicKinds.map(k => <NativeSelectOption key={k} value={k}>{topicKindLabel[k]}</NativeSelectOption>)}
        </NativeSelect>
        <FieldError />
      </Field>
      <Field name="keywords">
        <FieldLabel>Keywords</FieldLabel>
        <Input name="keywords" defaultValue={v?.keywords} placeholder="supabase, row level security" autoComplete="off" required />
        <FieldDescription>Separate them with commas. A post matches if it has any of them, as whole words.</FieldDescription>
        <FieldError />
      </Field>
      <Field name="excludes">
        <FieldLabel>Exclude words</FieldLabel>
        <Input name="excludes" defaultValue={v?.excludes} placeholder="hiring" autoComplete="off" />
        <FieldDescription>A post with any of these is left out. Optional.</FieldDescription>
        <FieldError />
      </Field>
      <Field name="competitors">
        <FieldLabel>Competitors</FieldLabel>
        <Input name="competitors" defaultValue={v?.competitors} placeholder="Neon, Firebase" autoComplete="off" />
        <FieldDescription>Posts naming them match too. Optional.</FieldDescription>
        <FieldError />
      </Field>
      <MatchPreview />
      <label className="flex items-center gap-2 type-label"><Checkbox name="hn" defaultChecked={v?.hn ?? true} />Collect from Hacker News</label>
      <label className="flex items-center gap-2 type-label"><Checkbox name="bluesky" defaultChecked={v?.bluesky ?? true} />Collect from Bluesky</label>
      <label className="flex items-center gap-2 type-label"><Checkbox name="threads" defaultChecked={v?.threads ?? false} />Collect from Threads</label>
      <Field name="feeds">
        <FieldLabel>RSS feeds</FieldLabel>
        <Input name="feeds" defaultValue={v?.feeds} placeholder="https://supabase.com/rss.xml" autoComplete="off" />
        <FieldDescription>Feed addresses, separated by commas. Each new one is fetched once to check it works. Optional.</FieldDescription>
        <FieldError />
      </Field>
      <FormActions>
        {edit
          ? <Button type="submit" pending={pending} pendingLabel="Saving">Save changes</Button>
          : <Button type="submit" pending={pending} pendingLabel="Creating">Create Topic</Button>}
      </FormActions>
      {state.error && <FormStatus status="fail">{state.error}</FormStatus>}
      {state.saved && <FormStatus>Saved. New posts use the new terms and sources; its matched posts are checked again within 5 minutes.</FormStatus>}
      {state.created && <FormStatus>Created {state.created}. Its first posts arrive within the hour.</FormStatus>}
    </Form>
  );
}

/** Tries the typed terms on recent posts without saving, so a weak keyword shows before the first run. */
function MatchPreview() {
  const [result, setResult] = useState<Preview>();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" variant="secondary" size="sm" pending={pending} pendingLabel="Checking"
        onClick={e => { const form = e.currentTarget.form; if (form) start(async () => setResult(await previewTopic(new FormData(form)))); }}>
        Preview matches
      </Button>
      {result && ('error' in result
        ? <FormStatus status="fail">{result.error}</FormStatus>
        : <>
            <p className="type-body-sm text-text-2">
              {result.matched} of {result.total} recent posts match: the last 7 days of this workspace&rsquo;s feeds and matches.
              Hacker News, Bluesky and Threads are searched per keyword, so a new keyword&rsquo;s posts from them arrive after saving.
            </p>
            {result.examples.length > 0 && (
              <ul className="flex list-disc flex-col gap-1 pl-5 type-body-sm">
                {result.examples.map((title, i) => <li key={i} className="wrap-anywhere">{title}</li>)}
              </ul>
            )}
          </>)}
    </div>
  );
}

export function TopicActions({id, name, values}: {id: string; name: string; values: TopicInput}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  return (
    <>
      <TableRowActions>
        <TableRowActionsMenu label={`Actions for ${name}`}>
          <TableRowActionsItem onClick={() => setEditing(true)}>Edit {name}</TableRowActionsItem>
          <TableRowActionsItem variant="destructive" onClick={() => setOpen(true)}>Delete {name}</TableRowActionsItem>
        </TableRowActionsMenu>
      </TableRowActions>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {name}</DialogTitle>
            <DialogDescription>Posts already collected aren&rsquo;t searched again for new keywords.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <TopicForm edit={{id, values}} />
          </DialogBody>
        </DialogContent>
      </Dialog>
      <Dialog role="alertdialog" open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {name}?</DialogTitle>
            <DialogDescription>Murmur stops listening for it, and its posts leave the inbox.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <DialogAction variant="destructive" onAction={() => deleteTopic(id)}>Delete Topic</DialogAction>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
