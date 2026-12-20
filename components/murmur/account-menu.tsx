'use client';
import {useTransition} from 'react';
import {Button} from '@/components/quartz/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuLinkItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/quartz/ui/dropdown-menu';

type Workspace = {id: string; name: string};

// The top bar's menu: which workspace you're in (switch it), settings, and sign out.
// Actions come in as props so this stays a plain client component.
export function AccountMenu({email, workspaces, currentId, onSwitch, onSignOut}: {
  email: string;
  workspaces: Workspace[];
  currentId: string;
  onSwitch: (id: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const [pending, start] = useTransition();
  const current = workspaces.find(w => w.id === currentId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" pending={pending} />}>{current?.name}</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={currentId} onValueChange={id => start(() => onSwitch(String(id)))}>
            {workspaces.map(w => <DropdownMenuRadioItem key={w.id} value={w.id}>{w.name}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem href="/sources">Sources</DropdownMenuLinkItem>
        <DropdownMenuLinkItem href="/settings/members">Members</DropdownMenuLinkItem>
        <DropdownMenuLinkItem href="/settings/appearance">Appearance</DropdownMenuLinkItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>{email}</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => start(onSignOut)}>Sign out</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
