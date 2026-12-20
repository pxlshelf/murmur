import {Alert, AlertDescription, AlertTitle} from '@/components/quartz/ui/alert';
import {ago, type Trouble} from '@/core/domain/source-health';

const names = (list: Trouble[]) => new Intl.ListFormat('en', {type: 'conjunction'}).format(list.map((t) => t.label));

function sentence(t: Trouble): string {
  if (t.health === 'rate_limited') return `${t.label} asked Murmur to slow down, so it is waiting before asking again.`;
  if (t.health === 'retrying') return `${t.label} failed its last try.`;
  return t.since ? `${t.label} stopped ${ago(t.since)}.` : `${t.label} stopped after several failed tries.`;
}

// REQ-044: one page alert names every source in trouble and since when (design-system.md). Down
// is fail; retrying and rate limited are warn. It stays until the trouble is gone: warn and fail
// never close.
export function DegradedAlert({trouble}: {trouble: Trouble[]}) {
  if (!trouble.length) return null;
  const down = trouble.filter((t) => t.health === 'down');
  const title = down.length
    ? `${names(down)} ${down.length === 1 ? "isn't" : "aren't"} collecting`
    : `${names(trouble)} ${trouble.length === 1 ? 'is' : 'are'} having trouble`;
  return (
    <Alert placement="page" status={down.length ? 'fail' : 'warn'}>
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {trouble.map((t) => `${sentence(t)} `)}
        Other sources are up to date. See Sources for details.
      </AlertDescription>
    </Alert>
  );
}
