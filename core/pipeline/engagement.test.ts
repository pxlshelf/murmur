// REQ-029: the engagement job refreshes young posts and queues their re-scores; it waits when the
// HN breaker isn't closed, and an unreadable payload is still stored before the run fails.
import {describe, expect, it} from 'vitest';
import type {RawPayload, SourceAdapter} from '../adapters/types';
import {refresh, type EngagementStore} from './engagement';

const payload: RawPayload = {source: 'hn', requestKey: 'k', fetchedAt: '2026-12-25T10:00:00Z', payload: {hits: [], nbPages: 1}};

function fakes(breaker = 'closed') {
  const calls = {saved: 0, queued: [] as string[], asked: [] as string[]};
  const store: EngagementStore = {
    tryLock: async () => true,
    releaseLock: async () => {},
    breaker: async () => breaker,
    toRefresh: async () => [{id: 'p1', external_id: 'hn-1'}, {id: 'p2', external_id: 'hn-2'}],
    saveFetch: async () => void calls.saved++,
    queueRescores: async (ids) => (calls.queued = ids).length,
  };
  const hn = {
    refreshEngagement: async (ids: string[]) => ((calls.asked = ids), {payloads: [payload]}),
    normalise: () => [],
  } as unknown as SourceAdapter;
  return {store, hn, calls};
}
const log = () => {};

describe('engagement job', () => {
  it('stores the fresh engagement and queues the posts for a re-score', async () => {
    const {store, hn, calls} = fakes();
    expect(await refresh(store, hn, 'run', log)).toMatchObject({items_in: 2, items_out: 2});
    expect(calls).toEqual({saved: 1, queued: ['p1', 'p2'], asked: ['hn-1', 'hn-2']});
  });

  it('waits while the HN breaker is not closed', async () => {
    const {store, hn, calls} = fakes('open');
    expect(await refresh(store, hn, 'run', log)).toMatchObject({items_in: 0});
    expect(calls.asked).toEqual([]);
  });

  it('stores an unreadable payload, then fails', async () => {
    const {store, hn, calls} = fakes();
    hn.normalise = () => { throw new Error('hn: payload shape changed'); };
    await expect(refresh(store, hn, 'run', log)).rejects.toThrow('shape changed');
    expect(calls.saved).toBe(1);
    expect(calls.queued).toEqual([]);
  });
});
