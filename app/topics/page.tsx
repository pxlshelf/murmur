import {Suspense} from 'react';
import {AppShell} from '@/components/murmur/app-shell';
import {topicKindLabel} from '@/components/murmur/meaning';
import {Empty, EmptyDescription, EmptyHeader, EmptyTitle} from '@/components/quartz/ui/empty-state';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/quartz/ui/table';
import type {TopicKind} from '@/core/domain/topic';
import {workspaces} from '@/lib/server/auth';
import {supabaseServer} from '@/lib/server/supabase';
import {TopicActions, TopicForm} from './topics-client';

export default function TopicsPage() {
  return (
    <AppShell crumbs={[{label: 'Topics'}]}>
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle>Topics</PageHeaderTitle>
            <PageHeaderDescription>What Murmur listens for. New posts are collected from Hacker News every 15 minutes.</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      <Suspense>
        <Topics />
      </Suspense>
      <section className="flex max-w-overlay-sm flex-col gap-4">
        <h2 className="type-heading">New Topic</h2>
        <TopicForm />
      </section>
    </AppShell>
  );
}

async function Topics() {
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const {data: topics, error} = await supabase.from('topics').select('id, kind, name, keywords, excludes, competitors')
    .eq('workspace_id', current.id).is('deleted_at', null).order('created_at');
  if (error) throw new Error(`Could not load the Topics: ${error.message}`);
  if (!topics.length) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Create your first Topic</EmptyTitle>
          <EmptyDescription>Name it and add the keywords to listen for, below.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Table title="Topics" count={topics.length}>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Kind</TableHead>
          <TableHead>Keywords</TableHead>
          <TableHead>Excludes</TableHead>
          <TableHead>Competitors</TableHead>
          <TableHead><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {topics.map(t => (
          <TableRow key={t.id}>
            <TableCell>{t.name}</TableCell>
            <TableCell>{topicKindLabel[t.kind as TopicKind]}</TableCell>
            <TableCell>{t.keywords.join(', ')}</TableCell>
            <TableCell>{t.excludes.join(', ') || 'None'}</TableCell>
            <TableCell>{t.competitors.join(', ') || 'None'}</TableCell>
            <TableCell><TopicActions id={t.id} name={t.name} values={{kind: t.kind, name: t.name, keywords: t.keywords.join(', '), excludes: t.excludes.join(', '), competitors: t.competitors.join(', ')}} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
