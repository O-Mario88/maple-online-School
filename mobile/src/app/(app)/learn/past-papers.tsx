import { router } from 'expo-router';
import { useMemo } from 'react';

import { Badge, Button, EmptyState, ErrorText, Loading, Screen } from '@/components/ui';
import { pastPaperRows, type PastPaperRow } from '@/features/learner/exam/past-papers';
import { PastPapersView } from '@/features/learner/exam/PastPapersView';
import { usePracticePapers } from '@/lib/learning/queries';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

/** Inventory 22 (list): past exam papers to solve with instant marking, each opening in the exam simulator. */
export default function PastPapersScreen() {
  const mock = mockData();
  if (!mock) return <LivePastPapers />;
  return (
    <Screen width="wide">
      <Badge label="Design preview · sample data" tone="info" />
      <PastPapersView rows={sampleRows(mock)} />
    </Screen>
  );
}

function LivePastPapers() {
  const papers = usePracticePapers();
  const rows = useMemo(() => pastPaperRows(papers.data ?? []), [papers.data]);
  return (
    <Screen width="wide">
      <PastPapersView rows={rows} status={status(papers, rows.length)} />
    </Screen>
  );
}

/** What stands in for the list while it loads, when it fails, and when Maple has no papers yet. */
function status(papers: { isPending: boolean; error: Error | null; data?: unknown }, count: number) {
  if (papers.error) return <ErrorText message={papers.error.message} />;
  if (papers.isPending) return <Loading label="Loading past papers" />;
  if (count > 0) return undefined;
  return (
    <EmptyState
      icon="book"
      title="No past papers yet"
      body="Papers you can answer against the clock appear here once Maple adds them. Past papers in the Digital Library are ready to read."
      action={<Button label="Open the Library" variant="secondary" onPress={() => router.push('/learn/library')} />}
    />
  );
}

/** The sample list. */
function sampleRows(m: MockData): PastPaperRow[] {
  return m.learner.pastPapers.map((p) => ({ id: p.id, exam: p.exam, subject: p.subject, year: p.year, paper: p.paper, minutes: p.minutes, marks: p.marks, board: p.board }));
}
