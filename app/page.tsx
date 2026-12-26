import Link from 'next/link';
import {redirect} from 'next/navigation';
import {Suspense} from 'react';
import {AppShell} from '@/components/murmur/app-shell';
import {bucketLabel} from '@/components/murmur/meaning';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Empty, EmptyDescription, EmptyHeader, EmptyTitle} from '@/components/quartz/ui/empty-state';
import {PaginationNav} from '@/components/quartz/ui/pagination';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/quartz/ui/table';
import {inboxHref, inboxViews, PAGE_SIZE, parseInbox, type InboxQuery} from '@/core/domain/inbox';
import type {Bucket} from '@/core/domain/score';
import {sourceLabel} from '@/core/domain/source-health';
import {workspaces} from '@/lib/server/auth';
import {supabaseServer} from '@/lib/server/supabase';
import {InboxFilters} from './inbox-filters';

const when = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'});

export default function InboxPage({searchParams}: PageProps<'/'>) {
  return (
    <AppShell crumbs={[{label: 'Inbox'}]}>
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle>Inbox</PageHeaderTitle>
            <PageHeaderDescription>Act now first, then Review, by score. FYI holds matches that scored under 50. Scores use rules only for now and are updated hourly in a post&rsquo;s first day.</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      <Suspense>
        <Posts searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

async function Posts({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const topicList = await supabase.from('topics').select('id, name').eq('workspace_id', current.id).is('deleted_at', null).order('name');
  if (topicList.error) throw new Error(`Could not load the Topics: ${topicList.error.message}`);
  const query = parseInbox(await searchParams, topicList.data.map(t => t.id));
  if (!query) redirect('/'); // a Topic that was deleted, or isn't in this workspace

  // Counts for the switch, with the same Topic filter, so each number matches the rows behind it.
  const count = async (buckets: readonly Bucket[]) => {
    let q = supabase.from('topic_posts').select('id, topics!inner(id)', {count: 'exact', head: true})
      .eq('workspace_id', current.id).is('topics.deleted_at', null).in('bucket', buckets);
    if (query.topic) q = q.eq('topic_id', query.topic);
    const {count: n, error} = await q;
    if (error) throw new Error(`Could not count the inbox: ${error.message}`);
    return n ?? 0;
  };
  const from = (query.page - 1) * PAGE_SIZE;
  let rowsQuery = supabase.from('topic_posts')
    .select('id, published_at, score_total, bucket, topics!inner(name), posts!inner(source, title, body)')
    .eq('workspace_id', current.id).is('topics.deleted_at', null).in('bucket', inboxViews[query.view]);
  if (query.topic) rowsQuery = rowsQuery.eq('topic_id', query.topic);
  const [inbox, fyi, {data: rows, error}] = await Promise.all([
    count(inboxViews.inbox),
    count(inboxViews.fyi),
    // Act now is 75 and up, Review 50 to 74, so score order is bucket order.
    rowsQuery.order('score_total', {ascending: false}).order('published_at', {ascending: false, nullsFirst: false}).order('id').range(from, from + PAGE_SIZE - 1),
  ]);
  if (error) throw new Error(`Could not load the inbox: ${error.message}`);
  const total = query.view === 'fyi' ? fyi : inbox;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <InboxFilters query={query} topics={topicList.data} counts={{inbox, fyi}} />
      {rows.length ? <PostTable rows={rows} title={query.view === 'fyi' ? 'FYI posts' : 'Posts'} total={total} /> : <NoPosts query={query} hasTopics={topicList.data.length > 0} />}
      {pages > 1 && <PaginationNav page={query.page} pages={pages} hrefPattern={pageHref(query)} />}
    </>
  );
}

/** Page links keep the Topic and view; PaginationNav fills in {page}. */
function pageHref(query: InboxQuery): string {
  const base = inboxHref({...query, page: 1});
  return `${base}${base.includes('?') ? '&' : '?'}page={page}`;
}

function NoPosts({query, hasTopics}: {query: InboxQuery; hasTopics: boolean}) {
  const [title, description] = !hasTopics
    ? ['No Topics yet', 'Create one under Topics in the account menu. New matches are scored within 5 minutes.']
    : query.page > 1
      ? ['No posts on this page', 'There are fewer pages now: go back to page 1.']
      : query.view === 'fyi'
        ? ['Nothing in FYI', 'Matches that score under 50 show up here.']
        : ['Nothing to act on or review yet', 'New matches are scored within 5 minutes.'];
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

type Row = {id: string; published_at: string | null; score_total: number | null; bucket: string | null; topics: {name: string}; posts: {source: string; title: string | null; body: string | null}};

function PostTable({rows, title, total}: {rows: Row[]; title: string; total: number}) {
  return (
    <Table title={title} count={total}>
      <TableHeader>
        <TableRow>
          <TableHead>Score</TableHead>
          <TableHead>Bucket</TableHead>
          <TableHead>Post</TableHead>
          <TableHead>Topic</TableHead>
          <TableHead>Source</TableHead>
          <TableHead>Published (UTC)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(r => {
          // Post text is untrusted: React renders it as text. The original link is on the post page.
          const text = r.posts.title || r.posts.body?.slice(0, 300) || 'Untitled post';
          return (
            <TableRow key={r.id}>
              <TableCell className="data">{r.score_total}</TableCell>
              <TableCell>{bucketLabel[r.bucket as Bucket]}</TableCell>
              <TableCell className="min-w-(--measure-short) whitespace-normal">
                <Link href={`/posts/${r.id}`} className="line-clamp-2 text-text-1 decoration-1 underline-offset-4 hover:underline">{text}</Link>
              </TableCell>
              <TableCell>{r.topics.name}</TableCell>
              <TableCell>{sourceLabel[r.posts.source] ?? r.posts.source}</TableCell>
              <TableCell className="data">{r.published_at ? when.format(new Date(r.published_at)) : 'Unknown'}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
