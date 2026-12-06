/**
 * A learner's Progress page in real builds (/learn/progress; docs/curriculum-cbc.md, 7c; specification §36, §50–52):
 * Overview (the four measures, what is to do, what to work on next, feedback, marks and report cards), Subjects (each
 * subject's measures, opened by topic and outcome), Skills (generic skills from assessed work) and Portfolio (their own
 * work). The view and an opened subject are kept in the address, so Back and a shared link return to them.
 */
import { router, useLocalSearchParams } from 'expo-router';

import { Button, ErrorText, Loading, Screen, Segmented } from '@/components/ui';
import { useLearnerProgress } from '@/lib/curriculum/progress-queries';

import { ProgressOverview } from './ProgressOverview';
import { ProgressPortfolio } from './ProgressPortfolio';
import { ProgressSkills } from './ProgressSkills';
import { ProgressSubjects } from './ProgressSubjects';

type View = 'overview' | 'subjects' | 'skills' | 'portfolio';

const VIEWS: readonly { value: View; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'subjects', label: 'Subjects' },
  { value: 'skills', label: 'Skills' },
  { value: 'portfolio', label: 'Portfolio' },
];

const KEY = /^(class|subject)-[1-9]\d{0,17}$/;

const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

function viewOf(param: string | undefined): View {
  return VIEWS.some((v) => v.value === param) ? (param as View) : 'overview';
}

export function LearnerProgressScreen() {
  const params = useLocalSearchParams<{ view?: string; subject?: string }>();
  const view = viewOf(one(params.view));
  const subjectParam = one(params.subject);
  const subject = subjectParam && KEY.test(subjectParam) ? subjectParam : null;
  const progress = useLearnerProgress();
  const show = (next: View) => router.setParams({ view: next, subject: undefined });
  return (
    <Screen title="My Learning Progress" subtitle="What you have covered, handed in, practised and been assessed on, kept apart" width="wide">
      <Segmented label="Progress views" options={VIEWS} value={view} onChange={show} />
      {view === 'portfolio' ? <ProgressPortfolio /> : null}
      {view !== 'portfolio' && progress.isPending ? <Loading label="Loading your progress" /> : null}
      {view !== 'portfolio' && progress.isError ? (
        <>
          <ErrorText message={progress.error.message} />
          <Button label="Try Again" variant="secondary" compact onPress={() => void progress.refetch()} />
        </>
      ) : null}
      {view === 'overview' && progress.data ? <ProgressOverview progress={progress.data} /> : null}
      {view === 'subjects' && progress.data ? (
        <ProgressSubjects subjects={progress.data.subjects} open={subject} onOpen={(key) => router.setParams({ subject: key ?? undefined })} />
      ) : null}
      {view === 'skills' && progress.data ? <ProgressSkills skills={progress.data.skills} /> : null}
    </Screen>
  );
}
