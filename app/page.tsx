import {Suspense} from 'react';
import {AppShell} from '@/components/murmur/app-shell';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Empty, EmptyDescription, EmptyHeader, EmptyTitle} from '@/components/quartz/ui/empty-state';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/quartz/ui/table';
import {httpUrl} from '@/core/adapters/shared';
import {sourceLabel} from '@/core/domain/source-health';
import {workspaces} from '@/lib/server/auth';
import {supabaseServer} from '@/lib/server/supabase';

// shortcut: newest 100 only, no paging or filters; add them with the ranked inbox (FEAT-009).
const LIMIT = 100;
const when = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'});

export default function InboxPage() {
  return (
    <AppShell crumbs={[{label: 'Inbox'}]}>
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle>Inbox</PageHeaderTitle>
            <PageHeaderDescription>The posts your Topics matched, newest first. Ranking comes next.</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      <Suspense>
        <Posts />
      </Suspense>
    </AppShell>
  );
}

async function Posts() {
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const {data: rows, error} = await supabase.from('topic_posts')
    .select('id, published_at, topics!inner(name), posts!inner(source, title, body, canonical_url)')
    .eq('workspace_id', current.id).is('topics.deleted_at', null)
    .order('published_at', {ascending: false, nullsFirst: false}).limit(LIMIT);
  if (error) throw new Error(`Could not load the inbox: ${error.message}`);
  if (!rows.length) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No posts yet</EmptyTitle>
          <EmptyDescription>Create a Topic under Topics in the account menu. Its first posts arrive within 20 minutes.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Table title="Posts" count={rows.length}>
      <TableHeader>
        <TableRow>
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
              <TableCell className="max-w-measure">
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
