import {AppShell} from '@/components/murmur/app-shell';
import {PageHeader, PageHeaderContent, PageHeaderDescription, PageHeaderRow, PageHeaderTitle} from '@/components/quartz/ui/page-header';
import {Empty, EmptyDescription, EmptyHeader, EmptyTitle} from '@/components/quartz/ui/empty-state';

export default function InboxPage() {
  return (
    <AppShell crumbs={[{label: 'Inbox'}]}>
      <PageHeader>
        <PageHeaderRow>
          <PageHeaderContent>
            <PageHeaderTitle>Inbox</PageHeaderTitle>
            <PageHeaderDescription>The posts that need you, ranked by score.</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeaderRow>
      </PageHeader>
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No Topics yet</EmptyTitle>
          <EmptyDescription>Create one under Topics in the account menu. The ranked inbox comes next.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </AppShell>
  );
}
