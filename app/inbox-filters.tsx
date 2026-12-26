'use client';
import {useRouter} from 'next/navigation';
import {useTransition} from 'react';
import {Label} from '@/components/quartz/ui/field';
import {SegmentedControl, SegmentedControlItem} from '@/components/quartz/ui/segmented-control';
import {NativeSelect, NativeSelectOption} from '@/components/quartz/ui/select';
import {inboxHref, type InboxQuery, type InboxView} from '@/core/domain/inbox';

/** The Topic picker and the Inbox / FYI switch. Each change is a new address, back at page 1. */
export function InboxFilters({query, topics, counts}: {query: InboxQuery; topics: {id: string; name: string}[]; counts: Record<InboxView, number>}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const go = (change: Partial<InboxQuery>) => startTransition(() => router.push(inboxHref({...query, ...change, page: 1})));
  return (
    <div className="flex flex-wrap items-end gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="inbox-topic">Topic</Label>
        <NativeSelect id="inbox-topic" value={query.topic ?? ''} onChange={e => go({topic: e.target.value || null})}>
          <NativeSelectOption value="">All Topics</NativeSelectOption>
          {topics.map(t => <NativeSelectOption key={t.id} value={t.id}>{t.name}</NativeSelectOption>)}
        </NativeSelect>
      </div>
      <SegmentedControl aria-label="Which posts" value={query.view} onValueChange={v => go({view: v as InboxView})}>
        <SegmentedControlItem value="inbox" count={counts.inbox}>Act now and Review</SegmentedControlItem>
        <SegmentedControlItem value="fyi" count={counts.fyi}>FYI</SegmentedControlItem>
      </SegmentedControl>
    </div>
  );
}
