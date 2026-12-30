import {Suspense} from 'react';
import {AppShell} from '@/components/murmur/app-shell';
import {topicKindLabel} from '@/components/murmur/meaning';
import {Empty, EmptyDescription, EmptyHeader, EmptyTitle} from '@/components/quartz/ui/empty-state';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/quartz/ui/table';
import {rssFeed, type TopicKind} from '@/core/domain/topic';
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
            <PageHeaderDescription>What Murmur listens for, and where. Each source is checked about once an hour.</PageHeaderDescription>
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
  const [{data: topics, error}, {data: feeds, error: feedError}] = await Promise.all([supabase.from('topics').select('id, kind, name, keywords, excludes, competitors, topic_sources(source, config, enabled)')
    .eq('workspace_id', current.id).is('deleted_at', null).order('created_at'),
    supabase.rpc('feed_counts', {ws: current.id})]);
  if (error) throw new Error(`Could not load the Topics: ${error.message}`);
  if (feedError) throw new Error(`Could not count the feeds: ${feedError.message}`);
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
  const names = new Map(topics.map(t => [t.id, t.name]));
  return (
    <>
    <Table title="Topics" count={topics.length}>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Kind</TableHead>
          <TableHead>Keywords</TableHead>
          <TableHead>Excludes</TableHead>
          <TableHead>Competitors</TableHead>
          <TableHead>Sources</TableHead>
          <TableHead><span className="sr-only">Actions</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {topics.map(t => {
          const on = t.topic_sources.filter(s => s.enabled);
          const hn = on.some(s => s.source === 'hn');
          const bluesky = on.some(s => s.source === 'bluesky');
          const threads = on.some(s => s.source === 'threads');
          const rss = on.flatMap(s => (s.source === 'rss' ? [rssFeed(s.config)] : []));
          const news = rss.includes('google_news');
          const feeds = rss.filter((f): f is string => f !== null && f !== 'google_news');
          const sources = [hn && 'Hacker News', bluesky && 'Bluesky', threads && 'Threads', news && 'Google News', feeds.length && (feeds.length === 1 ? '1 feed' : `${feeds.length} feeds`)].filter(Boolean).join(', ');
          return (
          <TableRow key={t.id}>
            <TableCell>{t.name}</TableCell>
            <TableCell>{topicKindLabel[t.kind as TopicKind]}</TableCell>
            <TableCell>{t.keywords.join(', ')}</TableCell>
            <TableCell>{t.excludes.join(', ') || 'None'}</TableCell>
            <TableCell>{t.competitors.join(', ') || 'None'}</TableCell>
            <TableCell>{sources || 'None'}</TableCell>
            <TableCell><TopicActions id={t.id} name={t.name} values={{kind: t.kind, name: t.name, keywords: t.keywords.join(', '), excludes: t.excludes.join(', '), competitors: t.competitors.join(', '), hn, bluesky, threads, feeds: feeds.join(', ')}} /></TableCell>
          </TableRow>
          );
        })}
      </TableBody>
    </Table>
    {feeds.length > 0 && (
      <Table title="Feeds, last 7 days" count={feeds.length}>
        <TableHeader>
          <TableRow>
            <TableHead>Feed</TableHead>
            <TableHead>Topic</TableHead>
            <TableHead className="text-end">In the inbox</TableHead>
            <TableHead className="text-end">Review or Act now</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {feeds.toSorted((a, b) => b.inbox - a.inbox).map(f => (
            <TableRow key={`${f.topic_id} ${f.url}`}>
              <TableCell className="wrap-anywhere">{f.url}</TableCell>
              <TableCell>{names.get(f.topic_id)}</TableCell>
              <TableCell className="data text-end">{f.inbox}</TableCell>
              <TableCell className="data text-end">{f.review}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )}
    </>
  );
}
