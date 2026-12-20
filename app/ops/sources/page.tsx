import {Suspense} from 'react';
import {AppShell} from '@/components/murmur/app-shell';
import {breakerMeaning} from '@/components/murmur/meaning';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Status} from '@/components/quartz/ui/status';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/quartz/ui/table';
import {ago, sourceLabel} from '@/core/domain/source-health';
import {budgetLeft, HOURLY_BUDGET, type SourceRow} from '@/core/pipeline/breaker';
import {operatorRest, requireOperator} from '@/lib/server/operator';

// REQ-110: per source, its breaker, last success, errors and rate budget. Operators only.
export default function OpsSourcesPage() {
  return (
    <AppShell crumbs={[{label: 'Operations'}, {label: 'Source health'}]}>
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle>Source health</PageHeaderTitle>
            <PageHeaderDescription>Every source across all workspaces. Runbook: RB-01 in docs/operations.md.</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      <Suspense>
        <Health />
      </Suspense>
    </AppShell>
  );
}

async function Health() {
  await requireOperator();
  const rest = operatorRest();
  const [rows, pairs] = await Promise.all([
    rest('source_state?select=*&order=source').then((r) => r.json() as Promise<SourceRow[]>),
    rest('topic_sources?select=source,status,attempts&enabled=eq.true').then((r) => r.json() as Promise<{source: string; status: string; attempts: number}[]>),
  ]);
  const sources = [...new Set([...rows.map((r) => r.source), ...pairs.map((p) => p.source)])].sort();
  return (
    <Table title="Sources" count={sources.length}>
      <TableHeader>
        <TableRow>
          <TableHead>Source</TableHead>
          <TableHead>Breaker</TableHead>
          <TableHead>Last success</TableHead>
          <TableHead>Pairs failing</TableHead>
          <TableHead>Requests this hour</TableHead>
          <TableHead>Last error</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sources.map((source) => {
          const r = rows.find((x) => x.source === source);
          const mine = pairs.filter((p) => p.source === source);
          const failing = mine.filter((p) => p.status === 'ready' && p.attempts > 0).length;
          const dead = mine.filter((p) => p.status === 'dead').length;
          const meaning = breakerMeaning[r?.breaker ?? 'closed'];
          const cap = HOURLY_BUDGET[source] ?? 0;
          return (
            <TableRow key={source}>
              <TableCell>{sourceLabel[source] ?? source}</TableCell>
              <TableCell>
                <Status status={meaning.status} label={meaning.word} />
                {r?.next_probe_at && r.breaker !== 'closed' && <p className="type-body-sm text-text-2">Next probe {new Date(r.next_probe_at).toISOString().slice(11, 16)} UTC</p>}
              </TableCell>
              <TableCell>{r?.last_success_at ? ago(r.last_success_at) : 'Never'}</TableCell>
              <TableCell className="data">{failing} failing, {dead} dead, of {mine.length}</TableCell>
              <TableCell className="data">{r ? cap - budgetLeft(r) : 0} of {cap}</TableCell>
              <TableCell>{r?.last_error ?? 'None'}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
