import {Suspense} from 'react';
import {AppShell} from '@/components/murmur/app-shell';
import {bucketLabel} from '@/components/murmur/meaning';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Empty, EmptyDescription, EmptyHeader, EmptyTitle} from '@/components/quartz/ui/empty-state';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/quartz/ui/table';
import {httpUrl} from '@/core/adapters/shared';
import type {Bucket} from '@/core/domain/score';
import {sourceLabel} from '@/core/domain/source-health';
import {workspaces} from '@/lib/server/auth';
import {supabaseServer} from '@/lib/server/supabase';

// shortcut: top 100 (FYI 50) only, no paging or filters; add them with the full inbox (FEAT-009).
const LIMIT = 100;
const FYI_LIMIT = 50;
const when = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'});

export default function InboxPage() {
  return (
    <AppShell crumbs={[{label: 'Inbox'}]}>
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle>Inbox</PageHeaderTitle>
            <PageHeaderDescription>Act now first, then Review, by score. Scores use rules only for now and are updated hourly in a post&rsquo;s first day.</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      <Suspense>
        <Posts buckets={['act_now', 'review']} limit={LIMIT} title="Posts" />
      </Suspense>
      {/* Founder (2026-12-25): show FYI below the inbox while scores are rules only. */}
      <section className="flex flex-col gap-4">
        <h2 className="type-heading">FYI</h2>
        <p className="type-body-sm text-text-2">Matched but scored under 50. A post moves up if its score rises.</p>
        <Suspense>
          <Posts buckets={['fyi']} limit={FYI_LIMIT} title="FYI posts" />
        </Suspense>
      </section>
    </AppShell>
  );
}

async function Posts({buckets, limit, title}: {buckets: Bucket[]; limit: number; title: string}) {
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const {data: rows, error} = await supabase.from('topic_posts')
    .select('id, published_at, score_total, bucket, topics!inner(name), posts!inner(source, title, body, canonical_url)')
    .eq('workspace_id', current.id).is('topics.deleted_at', null).in('bucket', buckets)
    // Act now is 75 and up, Review 50 to 74, so score order is bucket order.
    .order('score_total', {ascending: false}).order('published_at', {ascending: false, nullsFirst: false}).limit(limit);
  if (error) throw new Error(`Could not load the inbox: ${error.message}`);
  if (!rows.length && buckets.includes('fyi')) return <p className="type-body-sm text-text-2">None.</p>;
  if (!rows.length) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Nothing to act on or review yet</EmptyTitle>
          <EmptyDescription>New matches are scored within 5 minutes. No Topic yet? Create one under Topics in the account menu.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Table title={title} count={rows.length}>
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
          // Post text is untrusted: React renders it as text, and only http(s) links are kept.
          const text = r.posts.title || r.posts.body?.slice(0, 300) || 'Untitled post';
          const href = r.posts.canonical_url && httpUrl(r.posts.canonical_url);
          return (
            <TableRow key={r.id}>
              <TableCell className="data">{r.score_total}</TableCell>
              <TableCell>{bucketLabel[r.bucket as Bucket]}</TableCell>
              <TableCell className="min-w-(--measure-short) whitespace-normal">
                {href
                  ? <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="line-clamp-2 text-text-1 decoration-1 underline-offset-4 hover:underline">{text}</a>
                  : <span className="line-clamp-2">{text}</span>}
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
