'use client';
import {useTransition} from 'react';
import {Button} from '@/components/quartz/ui/button';
import {toast} from '@/components/quartz/ui/toast';

// Quartz coverage gap "retry for a failed job row": a secondary small Button that names what it
// replays, in the row's last cell. The row leaves the list once the replay is saved.
export function ReplayButton({name, replay}: {name: string; replay: () => Promise<{error?: string}>}) {
  const [pending, start] = useTransition();
  return (
    <Button variant="secondary" size="sm" pending={pending} pendingLabel="Replaying" onClick={() => start(async () => {
      const {error} = await replay();
      if (error) toast.fail(`Couldn't replay ${name}: ${error}`);
      else toast.success(`${name} will run again in the next collect`);
    })}>
      Replay {name}
    </Button>
  );
}
