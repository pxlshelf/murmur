import {notFound} from 'next/navigation';
import {Suspense} from 'react';
import {AppShell} from '@/components/murmur/app-shell';
import {bucketLabel, signalLabel} from '@/components/murmur/meaning';
import {DataList, DataListItem, DataListLabel, DataListValue} from '@/components/quartz/ui/data-list';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/quartz/ui/table';
import {httpUrl} from '@/core/adapters/shared';
import {explain, signals, weights, type Bucket, type ScoreInput, type Signal, type SignalResult} from '@/core/domain/score';
import {sourceLabel} from '@/core/domain/source-health';
import {currentUser, workspaces} from '@/lib/server/auth';
import {supabaseServer} from '@/lib/server/supabase';
import type {Vote} from './actions';
import {Feedback} from './feedback';

const when = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'});
const one = (n: number) => Math.round(n * 10) / 10;

export default function PostPage({params}: PageProps<'/posts/[id]'>) {
  return (
    <AppShell crumbs={[{label: 'Inbox', href: '/'}, {label: 'Post'}]}>
      <Suspense>
        <Post params={params} />
      </Suspense>
    </AppShell>
  );
}

async function Post({params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const {data: r, error} = await supabase.from('topic_posts')
    .select('id, published_at, score_total, bucket, topics!inner(name), posts!inner(source, title, body, canonical_url), scores!topic_posts_current_score_id_fkey(signals, inputs, rules_only)')
    .eq('id', id).eq('workspace_id', current.id).neq('stage', 'unmatched').is('topics.deleted_at', null).maybeSingle();
  // A malformed id is a missing post too, not a crash.
  if (error && error.code !== '22P02') throw new Error(`Could not load the post: ${error.message}`);
  if (!r) notFound();
  const me = await currentUser();
  const {data: mine, error: voteError} = await supabase.from('feedback').select('value').eq('topic_post_id', r.id).eq('user_id', me.id).maybeSingle();
  if (voteError) throw new Error(`Could not load your feedback: ${voteError.message}`);

  // Post text is untrusted: React renders it as text, and only http(s) links are kept.
  const source = sourceLabel[r.posts.source] ?? r.posts.source;
  const href = r.posts.canonical_url && httpUrl(r.posts.canonical_url);
  const title = r.posts.title || r.posts.body?.slice(0, 120) || 'Untitled post';
  return (
    <>
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle className="line-clamp-3 wrap-anywhere">{title}</PageHeaderTitle>
            <PageHeaderDescription>
              {href ? <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-text-1 decoration-1 underline-offset-4 hover:underline">Open on {source}</a> : `From ${source}`}
            </PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      <DataList>
        <DataListItem><DataListLabel>Score</DataListLabel><DataListValue numeric>{r.score_total ?? 'Not scored yet'}</DataListValue></DataListItem>
        <DataListItem><DataListLabel>Bucket</DataListLabel><DataListValue>{r.bucket ? bucketLabel[r.bucket as Bucket] : 'Not scored yet'}</DataListValue></DataListItem>
        <DataListItem><DataListLabel>Topic</DataListLabel><DataListValue>{r.topics.name}</DataListValue></DataListItem>
        <DataListItem><DataListLabel>Published (UTC)</DataListLabel><DataListValue numeric>{r.published_at ? when.format(new Date(r.published_at)) : 'Unknown'}</DataListValue></DataListItem>
      </DataList>
      <Feedback topicPostId={r.id} current={(mine?.value ?? null) as Vote | null} />
      {/* A body-only post's heading is its first 120 characters, so show the whole body unless the heading already is it. */}
      {r.posts.body && title !== r.posts.body && (
        <section className="flex flex-col gap-2">
          <h2 className="type-heading">Post</h2>
          <p className="max-w-(--measure) whitespace-pre-wrap wrap-anywhere type-body">{r.posts.body}</p>
        </section>
      )}
      {r.scores && <Why stored={r.scores} total={r.score_total} source={source} />}
    </>
  );
}

function Why({stored, total, source}: {stored: {signals: unknown; inputs: unknown; rules_only: boolean}; total: number | null; source: string}) {
  // Written by save_scores from core/domain/score.ts, so the shapes are ours.
  const scored = stored.signals as Record<Signal, SignalResult>;
  const input = stored.inputs as Omit<ScoreInput, 'post'>;
  const why = explain(input, scored, source);
  // shortcut: weights are v1's; read them by scoring_version when a v2 exists.
  const w = weights[input.kind];
  const points = signals.reduce((n, s) => n + scored[s].points, 0);
  const available = signals.reduce((n, s) => n + (scored[s].available ? w[s] : 0), 0);
  return (
    <section className="flex flex-col gap-4">
      <h2 className="type-heading">Why this score</h2>
      <p className="max-w-(--measure) type-body-sm text-text-2">
        {stored.rules_only ? 'Not explained: scored by rules only, because this post has no AI label yet. ' : ''}
        Signals that are left out don&rsquo;t count against the post: the score is {one(points)} of the {available} points
        that were available, so {total}.
      </p>
      <Table title="Signals" count={signals.length}>
        <TableHeader>
          <TableRow>
            <TableHead>Signal</TableHead>
            <TableHead>Why</TableHead>
            <TableHead>Points</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {signals.map(s => (
            <TableRow key={s}>
              <TableCell>{signalLabel[s]}</TableCell>
              <TableCell className="min-w-(--measure-short) whitespace-normal">{why[s]}</TableCell>
              <TableCell className="data">{scored[s].available ? `${one(scored[s].points)} of ${w[s]}` : 'Left out'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
