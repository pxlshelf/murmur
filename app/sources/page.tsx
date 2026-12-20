import {Suspense} from 'react';
import {AppShell} from '@/components/murmur/app-shell';
import {sourceStateMeaning} from '@/components/murmur/meaning';
import {Empty, EmptyDescription, EmptyHeader, EmptyTitle} from '@/components/quartz/ui/empty-state';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Status} from '@/components/quartz/ui/status';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/quartz/ui/table';
import {ago, pairHealth, pairLabel} from '@/core/domain/source-health';
import {workspaces} from '@/lib/server/auth';
import {supabaseServer} from '@/lib/server/supabase';

export default function SourcesPage() {
  return (
    <AppShell crumbs={[{label: 'Sources'}]}>
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle>Sources</PageHeaderTitle>
            <PageHeaderDescription>Where each Topic collects from, and when it last worked.</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      <Suspense>
        <Sources />
      </Suspense>
    </AppShell>
  );
}

async function Sources() {
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const [pairs, breakers] = await Promise.all([
    supabase.from('topic_sources')
      .select('id, source, config, enabled, status, attempts, last_success_at, last_error, topics (name)')
      .eq('workspace_id', current.id).order('created_at'),
    supabase.rpc('source_status'),
  ]);
  if (pairs.error) throw new Error(`Could not load the sources: ${pairs.error.message}`);
  if (breakers.error) throw new Error(`Could not load the source status: ${breakers.error.message}`);
  if (!pairs.data.length) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No sources yet</EmptyTitle>
          <EmptyDescription>Sources come with Topics. Topic setup arrives in Phase 3.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Table title="Sources" count={pairs.data.length}>
      <TableHeader>
        <TableRow>
          <TableHead>Topic</TableHead>
          <TableHead>Source</TableHead>
          <TableHead>State</TableHead>
          <TableHead>Last worked</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {pairs.data.map((p) => {
          const health = pairHealth(p, breakers.data.find((b) => b.source === p.source));
          const meaning = sourceStateMeaning[health];
          const trouble = (health === 'retrying' || health === 'down') && p.last_error;
          return (
            <TableRow key={p.id}>
              <TableCell>{p.topics?.name}</TableCell>
              <TableCell>{pairLabel(p)}</TableCell>
              <TableCell>
                <Status status={meaning.status} label={meaning.word} />
                {trouble && <p className="type-body-sm text-text-2">{p.last_error}</p>}
              </TableCell>
              <TableCell>{p.last_success_at ? ago(p.last_success_at) : 'Never'}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
