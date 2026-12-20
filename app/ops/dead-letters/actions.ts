'use server';
import {refresh} from 'next/cache';
import {operatorRest, requireOperator} from '@/lib/server/operator';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// REQ-112: back to its stage with attempts reset; replay_topic_source writes the audit_log row
// (`collect.replayed`, with the operator as actor). The next collect run picks it up.
export async function replayPair(id: string): Promise<{error?: string}> {
  const me = await requireOperator();
  if (!UUID.test(id)) return {error: 'That is not a dead letter id'};
  try {
    await operatorRest()('rpc/replay_topic_source', {method: 'POST', body: {p_id: id, p_actor: me.id}});
  } catch (err) {
    return {error: err instanceof Error ? err.message : String(err)};
  }
  refresh();
  return {};
}
