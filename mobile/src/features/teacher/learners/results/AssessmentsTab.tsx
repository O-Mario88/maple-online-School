/** The Assessments tab on real results, and on the sample's in a design build. */
import { useState } from 'react';

import { AssessmentsView } from './AssessmentsView';
import { type Setting, useCheckQuestion, useClassResult, useClassResults, useSetStudy, useStudyOptions } from './results-api';
import { chosenClasses, pickedFor, type Purpose, type Results, type StudyOptions, targets, type WorkResult } from './results-data';
import { SetStudyBox } from './SetStudyBox';
import type { ResultsAt } from '../students-tabs';

const wordsOf = (e: Error | null): string | null => e?.message ?? null;

/** What the box is open for, and what the teacher set it on; '' is Maple's own pick, the first. */
interface Asking {
  readonly purpose: Purpose;
  readonly on: string;
}

export function LiveAssessmentsTab(at: ResultsAt) {
  const { open, filters } = at;
  const [asking, setAsking] = useState<Asking | null>(null);
  const everyone = useClassResults([], filters.term);
  const classes = everyone.data?.classes ?? [];
  const narrowed = filters.group !== '' || filters.subject !== '';
  const ids = narrowed ? chosenClasses(classes, filters) : [];
  // Filters that leave no class are asked of no server: a request naming none is every class.
  const none = narrowed && ids.length === 0;
  const list = useClassResults(ids, filters.term);
  // Until the classes are known, a filtered result would be everyone's.
  const result = useClassResult(narrowed && none ? '' : open, ids);
  const check = useCheckQuestion(open, ids);
  const set = useSetStudy();

  const d = (open && result.data) || null;
  const notTheirs = none && everyone.data ? 'None of your classes match these filters.' : null;
  const topics = useStudyOptions(ids, null, 'support', asking !== null);
  const all = d && asking ? targets(d, topics.data?.topics ?? [], asking.purpose) : [];
  const target = all.find((t) => t.key === asking?.on) ?? (d?.questions.length ? all[0] : undefined) ?? null;
  const study = useStudyOptions(ids, target, asking?.purpose ?? 'support', asking !== null && target !== null);

  const shown: Results | null = list.data ? (none ? { ...list.data, assessments: [] } : list.data) : null;
  return (
    <>
      <AssessmentsView
        list={{ data: shown && { ...shown, classes: everyone.data?.classes ?? shown.classes }, error: wordsOf(list.error), onRetry: () => void list.refetch() }}
        {...at}
        result={{ data: d, error: notTheirs ?? wordsOf(result.error), onRetry: () => void result.refetch() }}
        onCheck={check}
        onSet={(purpose) => setAsking({ purpose, on: '' })}
      />
      {d && asking ? (
        <SetStudyBox
          purpose={asking.purpose}
          subject={d.subject}
          picked={pickedFor(d, target, asking.purpose)}
          everyone={d.results}
          classes={classes.filter((c) => (ids.length === 0 || ids.includes(c.id)) && c.subject === d.subject)}
          targets={all}
          target={target}
          onTarget={(on) => setAsking({ ...asking, on })}
          study={study.isPlaceholderData ? null : (study.data ?? null)}
          problem={wordsOf(study.error ?? topics.error)}
          onSet={(s: Setting) => set(s)}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}

export interface SampleResults {
  readonly results: Results;
  readonly works: Readonly<Record<string, WorkResult>>;
  readonly study: StudyOptions;
}

export function SampleAssessmentsTab({ sample, ...at }: ResultsAt & { sample: SampleResults }) {
  const { open, filters } = at;
  const [fine, setFine] = useState<readonly string[]>([]);
  const [asking, setAsking] = useState<Asking | null>(null);
  const ids = chosenClasses(sample.results.classes, filters);
  const given = sample.works[open];
  const d: WorkResult | null = given ? { ...given, questions: given.questions.map((q) => (fine.includes(q.key) ? { ...q, doubt: null, checked: true } : q)) } : null;
  const all = d && asking ? targets(d, sample.study.topics, asking.purpose) : [];
  const target = all.find((t) => t.key === asking?.on) ?? all[0] ?? null;
  const nothing = { error: null, onRetry: () => undefined };
  return (
    <>
      <AssessmentsView
        list={{ data: ids.length > 0 ? sample.results : { ...sample.results, assessments: [] }, ...nothing }}
        {...at}
        open={d ? open : ''}
        result={{ data: d, ...nothing }}
        onCheck={async (key, yes) => setFine((was) => (yes ? [...was, key] : was.filter((k) => k !== key)))}
        onSet={(purpose) => setAsking({ purpose, on: '' })}
      />
      {d && asking ? (
        <SetStudyBox
          purpose={asking.purpose}
          subject={d.subject}
          picked={pickedFor(d, target, asking.purpose)}
          everyone={d.results}
          classes={sample.results.classes}
          targets={all}
          target={target}
          onTarget={(on) => setAsking({ ...asking, on })}
          study={sample.study}
          problem={null}
          onSet={async (s) => ({ learners: 'learners' in s.audience ? s.audience.learners.length : d.learners, leftOut: [] })}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}
