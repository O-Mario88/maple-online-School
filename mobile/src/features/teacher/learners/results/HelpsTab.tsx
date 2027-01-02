/** The What helps tab on the classes' own marks, and on the sample's in a design build. */
import type { HelpsAt } from '../students-tabs';
import { type Help, topicNames } from './helps-data';
import { HelpsView } from './HelpsView';
import { useClassResults, useHelps, useTopics } from './results-api';
import { chosenClasses, type Results } from './results-data';
import type { Topic } from './outcomes-data';

export function LiveHelpsTab({ filters, onFilters }: HelpsAt) {
  const everyone = useClassResults([], '');
  const classes = everyone.data?.classes ?? [];
  const narrowed = filters.group !== '' || filters.subject !== '';
  const ids = narrowed ? chosenClasses(classes, filters) : [];
  // Filters that leave no class are asked of no server: a request naming none is every class.
  const none = narrowed && ids.length === 0;
  const ready = everyone.data !== undefined && !none;
  const topics = useTopics(ids, '', ready);
  const topic = filters.topic ? topics.data?.find((t) => t.name === filters.topic)?.id : undefined;
  // A topic these classes don't have has nothing to compare.
  const missing = filters.topic !== '' && topics.data !== undefined && topic === undefined;
  const kinds = useHelps(ids, filters.term, topic ?? 0, ready && !missing && (filters.topic === '' || topic !== undefined));
  const error = everyone.error ?? (filters.topic ? topics.error : null) ?? kinds.error;
  return (
    <HelpsView
      classes={classes}
      terms={everyone.data?.terms ?? []}
      topics={topicNames(none ? [] : (topics.data ?? []))}
      kinds={{
        data: none || missing ? [] : (kinds.data ?? null),
        error: error?.message ?? null,
        onRetry: () => void (everyone.error ? everyone.refetch() : topics.error ? topics.refetch() : kinds.refetch()),
      }}
      filters={filters}
      onFilters={onFilters}
    />
  );
}

export interface SampleHelps {
  readonly results: Results;
  readonly topics: readonly Topic[];
  readonly helps: readonly Help[];
}

export function SampleHelpsTab({ sample, filters, onFilters }: HelpsAt & { sample: SampleHelps }) {
  const shown = chosenClasses(sample.results.classes, filters).length > 0;
  return (
    <HelpsView classes={sample.results.classes} terms={sample.results.terms} topics={topicNames(sample.topics)} kinds={{ data: shown ? sample.helps : [], error: null, onRetry: () => undefined }} filters={filters} onFilters={onFilters} />
  );
}
