/** The Support tab on what the teacher has set, and on the sample's in a design build. */
import { useState } from 'react';

import type { SupportAt } from '../students-tabs';
import { neededBy, type Topic, type TopicDetail } from './outcomes-data';
import { type Setting, type SetOutcome, useClassResults, useSetStudy, useStudyOptions, useSupport, useTopic, useTopics } from './results-api';
import { chosenClasses, type Results, type StudyOptions, type Target } from './results-data';
import { SetStudyBox } from './SetStudyBox';
import { type Support, supportTargets } from './support-data';
import { SupportView } from './SupportView';

const wordsOf = (e: Error | null): string | null => e?.message ?? null;
const topicIn = (key: string): number => Number(key.split(':')[0]) || 0;

interface BoxProps {
  readonly topics: readonly Topic[];
  /** The topic the box is on, null until it is read. */
  readonly d: TopicDetail | null;
  readonly target: Target;
  readonly classes: Results['classes'];
  readonly study: StudyOptions | null;
  readonly problem: string | null;
  readonly onTarget: (key: string) => void;
  readonly onSet: (s: Setting) => Promise<SetOutcome>;
  readonly onClose: () => void;
}

function NewSupportBox({ topics, d, classes, ...rest }: BoxProps) {
  const on = topics.find((t) => t.id === rest.target.topic);
  return (
    <SetStudyBox
      purpose="support"
      subject={on?.subject ?? ''}
      picked={d ? neededBy(d, rest.target, 'support') : []}
      everyone={d?.results ?? []}
      classes={classes.filter((c) => c.subject === on?.subject && c.level === on?.level)}
      targets={supportTargets(topics, d)}
      {...rest}
    />
  );
}

export function LiveSupportTab({ filters, onFilters }: SupportAt) {
  // '' is Maple's own pick, the topic to teach again first; null is a closed box.
  const [asking, setAsking] = useState<string | null>(null);
  const everyone = useClassResults([], filters.term);
  const classes = everyone.data?.classes ?? [];
  const narrowed = filters.group !== '' || filters.subject !== '';
  const ids = narrowed ? chosenClasses(classes, filters) : [];
  // Filters that leave no class are asked of no server: a request naming none is every class.
  const none = narrowed && ids.length === 0;
  const ready = everyone.data !== undefined && !none;
  const list = useSupport(ids, filters.term, ready);
  const topics = useTopics(ids, '', ready);
  const all = none ? [] : (topics.data ?? []);
  const wanted = asking === null ? 0 : topicIn(asking || (supportTargets(all, null)[0]?.key ?? ''));
  const topic = useTopic(wanted, ids, ready && wanted > 0);
  const set = useSetStudy();
  const d = topic.data?.id === wanted ? topic.data : null;
  const targets = supportTargets(all, d);
  const target = targets.find((t) => t.key === asking) ?? targets.find((t) => t.topic === wanted) ?? null;
  const study = useStudyOptions(ids, target, 'support', asking !== null && target !== null);
  return (
    <>
      <SupportView
        classes={classes}
        terms={everyone.data?.terms ?? []}
        list={{ data: everyone.data && (none || list.data) ? (none ? [] : (list.data ?? [])) : null, error: wordsOf(everyone.error ?? list.error), onRetry: () => void (everyone.error ? everyone.refetch() : list.refetch()) }}
        filters={filters}
        onFilters={onFilters}
        onSet={all.length > 0 ? () => setAsking('') : undefined}
      />
      {target && asking !== null ? (
        <NewSupportBox
          topics={all}
          d={d}
          target={target}
          classes={classes.filter((c) => ids.length === 0 || ids.includes(c.id))}
          study={study.isPlaceholderData ? null : (study.data ?? null)}
          problem={wordsOf(topic.error ?? study.error)}
          onTarget={setAsking}
          onSet={set}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}

export interface SampleSupport {
  readonly results: Results;
  readonly topics: readonly TopicDetail[];
  readonly study: StudyOptions;
  readonly support: readonly Support[];
}

export function SampleSupportTab({ sample, filters, onFilters }: SupportAt & { sample: SampleSupport }) {
  const [asking, setAsking] = useState<string | null>(null);
  const classes = sample.results.classes;
  const shown = chosenClasses(classes, filters).length > 0;
  const wanted = topicIn(asking || supportTargets(sample.topics, null)[0].key);
  const d = sample.topics.find((t) => t.id === wanted) ?? null;
  const targets = supportTargets(sample.topics, d);
  const target = targets.find((t) => t.key === asking) ?? targets[0];
  return (
    <>
      <SupportView classes={classes} terms={sample.results.terms} list={{ data: shown ? sample.support : [], error: null, onRetry: () => undefined }} filters={filters} onFilters={onFilters} onSet={() => setAsking('')} />
      {asking !== null ? (
        <NewSupportBox
          topics={sample.topics}
          d={d}
          target={target}
          classes={classes}
          study={sample.study}
          problem={null}
          onTarget={setAsking}
          onSet={async (s) => ({ learners: 'learners' in s.audience ? s.audience.learners.length : (d?.learners ?? 0), leftOut: [] })}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}
