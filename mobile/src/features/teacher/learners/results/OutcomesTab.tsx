/** The Outcomes tab on the classes' real standing, and on the sample's in a design build. */
import { type Href, router } from 'expo-router';
import { useState } from 'react';

import { useShell } from '@/components/ui';

import { OutcomesView } from './OutcomesView';
import { firstOpen, neededBy, outcomeTargets, revisionHref, type Topic, type TopicDetail, topicsShown } from './outcomes-data';
import { type Setting, type SetOutcome, useClassResults, useSetStudy, useStudyOptions, useTopic, useTopics } from './results-api';
import { chosenClasses, type Filters, type Results, type StudyOptions, type Target } from './results-data';
import { SetStudyBox } from './SetStudyBox';
import type { TopicsAt } from '../students-tabs';

const wordsOf = (e: Error | null): string | null => e?.message ?? null;

/** On a laptop the topic to look at first is open beside the list; on a phone the list comes first. */
function topicOpen(asked: number, wide: boolean, topics: readonly Topic[], f: Filters): number {
  if (asked > 0 || !wide) return asked;
  return firstOpen(topicsShown(topics, f.band).marked)?.id ?? 0;
}

interface BoxProps {
  readonly d: TopicDetail;
  readonly classes: Results['classes'];
  readonly study: StudyOptions | null;
  readonly problem: string | null;
  readonly targets: readonly Target[];
  readonly target: Target;
  readonly onTarget: (key: string) => void;
  readonly onSet: (s: Setting) => Promise<SetOutcome>;
  readonly onClose: () => void;
}

function SupportBox({ d, classes, ...rest }: BoxProps) {
  return (
    <SetStudyBox
      purpose="support"
      subject={d.subject}
      picked={neededBy(d, rest.target, 'support')}
      everyone={d.results}
      classes={classes.filter((c) => c.subject === d.subject && c.level === d.level)}
      {...rest}
    />
  );
}

export function LiveOutcomesTab({ open: asked, filters, onFilters, onOpen, onBack }: TopicsAt) {
  const { wide } = useShell();
  // '' is Maple's own pick, the first; null is a closed box.
  const [asking, setAsking] = useState<string | null>(null);
  const everyone = useClassResults([], filters.term);
  const classes = everyone.data?.classes ?? [];
  const narrowed = filters.group !== '' || filters.subject !== '';
  const ids = narrowed ? chosenClasses(classes, filters) : [];
  // Filters that leave no class are asked of no server: a request naming none is every class.
  const none = narrowed && ids.length === 0;
  const ready = everyone.data !== undefined && !none;
  const list = useTopics(ids, filters.term, ready);
  const topics = none ? [] : (list.data ?? []);
  const open = none ? 0 : topicOpen(asked, wide, topics, filters);
  const topic = useTopic(open, ids, ready);
  const set = useSetStudy();

  const d = topic.data ?? null;
  const all = d ? outcomeTargets(d) : [];
  const target = all.find((t) => t.key === asking) ?? all[0] ?? null;
  const study = useStudyOptions(ids, target, 'support', asking !== null && target !== null);
  const shownClasses = classes.filter((c) => ids.length === 0 || ids.includes(c.id));
  return (
    <>
      <OutcomesView
        classes={classes}
        terms={everyone.data?.terms ?? []}
        list={{ data: everyone.data && (none || list.data) ? topics : null, error: wordsOf(everyone.error ?? list.error), onRetry: () => void (everyone.error ? everyone.refetch() : list.refetch()) }}
        filters={filters}
        onFilters={onFilters}
        open={open}
        onOpen={(id) => onOpen(id, !wide)}
        onBack={onBack}
        topic={{ data: d, error: wordsOf(topic.error), onRetry: () => void topic.refetch() }}
        onSupport={() => setAsking('')}
        onRevision={() => d && router.push(revisionHref(d.name, shownClasses.filter((c) => c.subject === d.subject && c.level === d.level).map((c) => c.id)) as Href)}
      />
      {d && target && asking !== null ? (
        <SupportBox
          d={d}
          classes={shownClasses}
          targets={all}
          target={target}
          onTarget={setAsking}
          study={study.isPlaceholderData ? null : (study.data ?? null)}
          problem={wordsOf(study.error)}
          onSet={set}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}

export interface SampleOutcomes {
  readonly results: Results;
  readonly topics: readonly TopicDetail[];
  readonly study: StudyOptions;
}

export function SampleOutcomesTab({ sample, open: asked, filters, onFilters, onOpen, onBack }: TopicsAt & { sample: SampleOutcomes }) {
  const { wide } = useShell();
  const [asking, setAsking] = useState<string | null>(null);
  const classes = sample.results.classes;
  const ids = chosenClasses(classes, filters);
  const topics = ids.length > 0 ? sample.topics : [];
  const open = topicOpen(asked, wide, topics, filters);
  const d = topics.find((t) => t.id === open) ?? null;
  const all = d ? outcomeTargets(d) : [];
  const target = all.find((t) => t.key === asking) ?? all[0] ?? null;
  const nothing = { error: null, onRetry: () => undefined };
  return (
    <>
      <OutcomesView
        classes={classes}
        terms={sample.results.terms}
        list={{ data: topics, ...nothing }}
        filters={filters}
        onFilters={onFilters}
        open={d ? open : 0}
        onOpen={(id) => onOpen(id, !wide)}
        onBack={onBack}
        topic={{ data: d, ...nothing }}
        onSupport={() => setAsking('')}
        onRevision={() => d && router.push(revisionHref(d.name, ids) as Href)}
      />
      {d && target && asking !== null ? (
        <SupportBox
          d={d}
          classes={classes}
          targets={all}
          target={target}
          onTarget={setAsking}
          study={sample.study}
          problem={null}
          onSet={async (s) => ({ learners: 'learners' in s.audience ? s.audience.learners.length : d.learners, leftOut: [] })}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}
