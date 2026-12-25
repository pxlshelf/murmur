'use client';
import {useOptimistic, useTransition} from 'react';
import {Button} from '@/components/quartz/ui/button';
import {vote, type Vote} from './actions';

/** Useful / Not useful: one vote each, the latest wins. Pressing your current vote again keeps it. */
export function Feedback({topicPostId, current}: {topicPostId: string; current: Vote | null}) {
  const [shown, setShown] = useOptimistic(current);
  const [pending, start] = useTransition();
  const choose = (value: Vote) => (on: boolean) => {
    if (!on || pending) return;
    start(async () => {
      setShown(value);
      await vote(topicPostId, value);
    });
  };
  return (
    <div role="group" aria-label="Was this post useful?" className="flex items-center gap-2">
      <Button variant="secondary" pressed={shown === 'useful'} onPressedChange={choose('useful')}>Useful</Button>
      <Button variant="secondary" pressed={shown === 'not_useful'} onPressedChange={choose('not_useful')}>Not useful</Button>
    </div>
  );
}
