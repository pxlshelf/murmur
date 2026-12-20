import {Suspense, type ReactNode} from 'react';
import {Alert, AlertTitle} from '@/components/quartz/ui/alert';
import {BreadcrumbTrail} from '@/components/quartz/ui/breadcrumb';
import {degraded} from '@/core/domain/source-health';
import {switchWorkspace, signOut} from '@/lib/server/account-actions';
import {workspaces} from '@/lib/server/auth';
import {isOperator} from '@/lib/server/operator-ids';
import {supabaseServer} from '@/lib/server/supabase';
import {AccountMenu} from './account-menu';
import {DegradedAlert} from './degraded-alert';

// Quartz's page shell without its sidebar: the registry has no Sidebar component (OD-18, docs/handoff.md).
// Top bar with the breadcrumb (never the h1) and the account menu, the degraded alert as a band
// under it (REQ-044), then the list page container.
export function AppShell({crumbs, children}: {crumbs: {label: string; href?: string}[]; children: ReactNode}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 flex h-(--topbar) shrink-0 items-center justify-between gap-2 bg-page px-(--gutter-sm) sm:px-(--gutter)">
        <BreadcrumbTrail items={crumbs} />
        {/* The session is read per request, so it streams in after the static shell. */}
        <Suspense>
          <Account />
        </Suspense>
      </header>
      <Suspense>
        <Degraded />
      </Suspense>
      <main className="mx-auto flex w-full max-w-(--container) flex-col gap-6 px-(--gutter-sm) py-6 sm:px-(--gutter)">
        {children}
      </main>
    </div>
  );
}

async function Account() {
  const {me, all, current} = await workspaces();
  const operator = isOperator(me.id, process.env.OPERATOR_USER_IDS);
  return <AccountMenu email={me.email} workspaces={all} currentId={current.id} operator={operator} onSwitch={switchWorkspace} onSignOut={signOut} />;
}

async function Degraded() {
  const {current} = await workspaces();
  const supabase = await supabaseServer();
  const [pairs, breakers] = await Promise.all([
    supabase.from('topic_sources').select('source, config, enabled, status, attempts, last_success_at').eq('workspace_id', current.id),
    supabase.rpc('source_status'),
  ]);
  // The page still works without the check (R6), but says the check itself failed: never silent.
  if (pairs.error || breakers.error) {
    return <Alert placement="page" status="warn"><AlertTitle>Couldn&apos;t check whether your sources are collecting</AlertTitle></Alert>;
  }
  return <DegradedAlert trouble={degraded(pairs.data, breakers.data)} />;
}
