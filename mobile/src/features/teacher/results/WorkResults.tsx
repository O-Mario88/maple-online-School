/** A piece of work's results on the teacher's own classes, and setting support or a challenge from them. */
import { useState } from 'react';

import { type Setting, useCheckQuestion, useClassResult, useSetStudy, useStudyOptions, useSupport } from './results-api';
import { Waiting } from './parts';
import { pickedFor, type Purpose, targets } from './results-data';
import { SetStudyBox } from './SetStudyBox';
import { supportFrom } from './support-data';
import { WorkResultView } from './WorkResultView';

const wordsOf = (e: Error | null): string | null => e?.message ?? null;

/** What the box is open for, and what the teacher set it on; '' is Maple's own pick, the first. */
interface Asking {
  readonly purpose: Purpose;
  readonly on: string;
}

interface Props {
  /** `work-12`, `activity-3` or `exercise-7`. */
  readonly work: string;
  /** The words of the way back. */
  readonly back: string;
  readonly onBack: () => void;
}

export function WorkResults({ work, back, onBack }: Props) {
  const [group, setGroup] = useState('');
  const [asking, setAsking] = useState<Asking | null>(null);
  const asked = group ? [Number(group)] : [];
  const result = useClassResult(work, asked);
  const check = useCheckQuestion(work, asked);
  const set = useSetStudy();

  const d = result.data ?? null;
  const classes = (d?.classes ?? []).filter((c) => group === '' || String(c.id) === group);
  const ids = classes.map((c) => c.id);
  const support = useSupport(ids, ids.length > 0);
  const topics = useStudyOptions(ids, null, 'support', asking !== null);
  const all = d && asking ? targets(d, topics.data?.topics ?? [], asking.purpose) : [];
  const target = all.find((t) => t.key === asking?.on) ?? (d?.questions.length ? all[0] : undefined) ?? null;
  const study = useStudyOptions(ids, target, asking?.purpose ?? 'support', asking !== null && target !== null);

  if (!d) return <Waiting reading={{ data: null, error: wordsOf(result.error), onRetry: () => void result.refetch() }} label="Loading the results" onBack={onBack} backWords={back} />;
  return (
    <>
      <WorkResultView
        d={d}
        group={group}
        onGroup={setGroup}
        support={supportFrom(d, support.data ?? [])}
        back={back}
        onBack={onBack}
        onCheck={check}
        onSet={(purpose) => setAsking({ purpose, on: '' })}
      />
      {asking ? (
        <SetStudyBox
          purpose={asking.purpose}
          subject={d.subject}
          picked={pickedFor(d, target, asking.purpose)}
          everyone={d.results}
          classes={classes.filter((c) => c.subject === d.subject)}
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
