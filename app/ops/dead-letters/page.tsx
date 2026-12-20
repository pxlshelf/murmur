import {Suspense} from 'react';
import {AppShell} from '@/components/murmur/app-shell';
import {ReplayButton} from '@/components/murmur/replay-button';
import {Empty, EmptyDescription, EmptyHeader, EmptyTitle} from '@/components/quartz/ui/empty-state';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/quartz/ui/table';
import {pairLabel} from '@/core/domain/source-health';
import {operatorRest, requireOperator} from '@/lib/server/operator';
import {replayPair} from './actions';

type DeadLetter = {stage: string; id: string; workspace: string; topic: string; source: string; config: unknown; attempts: number; last_error: string | null};

// REQ-112, FEAT-014: every item that ran out of tries, with its reason and a replay. Operators only.
export default function DeadLettersPage() {
  return (
    <AppShell crumbs={[{label: 'Operations'}, {label: 'Dead letters'}]}>
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle>Dead letters</PageHeaderTitle>
            <PageHeaderDescription>Items that ran out of tries. Fix the cause first, then replay. Runbook: RB-02 in docs/operations.md.</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      <Suspense>
        <DeadLetters />
      </Suspense>
    </AppShell>
  );
}

async function DeadLetters() {
  await requireOperator();
  const rows = (await (await operatorRest()('v_dead_letters?select=*&order=workspace,topic')).json()) as DeadLetter[];
  if (!rows.length) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No dead letters</EmptyTitle>
          <EmptyDescription>Every item is collecting or still retrying.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Table title="Dead letters" count={rows.length}>
      <TableHeader>
        <TableRow>
          <TableHead>Stage</TableHead>
          <TableHead>Workspace</TableHead>
          <TableHead>Topic</TableHead>
          <TableHead>Source</TableHead>
          <TableHead>Tries</TableHead>
          <TableHead>Reason</TableHead>
          <TableHead><span className="sr-only">Replay</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => {
          const label = pairLabel(r);
          return (
            <TableRow key={`${r.stage}:${r.id}`}>
              <TableCell>{r.stage === 'collect' ? 'Collect' : r.stage}</TableCell>
              <TableCell>{r.workspace}</TableCell>
              <TableCell>{r.topic}</TableCell>
              <TableCell>{label}</TableCell>
              <TableCell className="data">{r.attempts}</TableCell>
              <TableCell>{r.last_error ?? 'None recorded'}</TableCell>
              <TableCell><ReplayButton name={`${r.topic} from ${label}`} replay={replayPair.bind(null, r.id)} /></TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
