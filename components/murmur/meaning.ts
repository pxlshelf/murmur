// The one meaning map (layer 3): product terms to Quartz variants. Every screen imports from here.
// Rules and reasons: docs/design-system.md#meaning-map-layer-3.
import type {Kind} from '@/lib/quartz/kind';
import type {StatusValue} from '@/components/quartz/ui/status';
import type {SourceHealth} from '@/core/domain/source-health';
import type {BreakerState} from '@/core/pipeline/breaker';

// Intent labels are Quartz's five kinds, shown as a word (D3, ADR-003). No intent: no kind.
export const intents = ['complaint', 'churn_risk', 'buying', 'hiring', 'praise'] as const;
export type Intent = (typeof intents)[number];
export const intentMeaning = {
  complaint: {kind: 'agent', label: 'Complaint'},
  churn_risk: {kind: 'key', label: 'Churn risk'},
  buying: {kind: 'run', label: 'Buying'},
  hiring: {kind: 'deploy', label: 'Hiring'},
  praise: {kind: 'model', label: 'Praise'},
} as const satisfies Record<Intent, {kind: Kind; label: string}>;

// Buckets are never colour: rank order, a neutral label and the score in data type.
export const buckets = ['act_now', 'review', 'fyi'] as const;
export type Bucket = (typeof buckets)[number];
export const bucketLabel = {act_now: 'Act now', review: 'Review', fyi: 'FYI'} as const satisfies Record<Bucket, string>;

// Topic kinds are text, never a hue.
export const topicKinds = ['brand', 'niche', 'client_hunting'] as const;
export type TopicKind = (typeof topicKinds)[number];
export const topicKindLabel = {brand: 'Brand', niche: 'Niche or market', client_hunting: 'Client hunting'} as const satisfies Record<TopicKind, string>;

// Warm is trouble: warn and fail only for system trouble, never for a post's content.
// The states themselves are core/domain/source-health.ts.
export const sourceStateMeaning = {
  collecting: {status: 'ok', word: 'Collecting'},
  retrying: {status: 'warn', word: 'Retrying'},
  rate_limited: {status: 'warn', word: 'Rate limited'},
  down: {status: 'fail', word: 'Down'},
  paused: {status: 'idle', word: 'Paused'},
  not_started: {status: 'idle', word: 'Not started'},
} as const satisfies Record<SourceHealth, {status: StatusValue; word: string}>;

// Operator source health: the breaker itself (architecture.md "Breaker state").
export const breakerMeaning = {
  closed: {status: 'ok', word: 'Closed'},
  half_open: {status: 'warn', word: 'Probing'},
  open: {status: 'fail', word: 'Open'},
} as const satisfies Record<BreakerState, {status: StatusValue; word: string}>;

export const channelStateMeaning = {
  connected: {status: 'ok', word: 'Connected'},
  disconnected: {status: 'fail', word: 'Disconnected'},
} as const satisfies Record<string, {status: StatusValue; word: string}>;
export type ChannelState = keyof typeof channelStateMeaning;

// A post scored without AI is fine, its explanation is missing: a neutral word, not a warning.
export const rulesOnlyLabel = 'Not explained';
