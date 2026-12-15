import { router } from 'expo-router';
import { useMemo, useState } from 'react';

import { Badge, Button, EmptyState, ErrorText, Loading } from '@/components/ui';
import { pastPaperRows, type PastPaperRow } from '@/features/learner/exam/past-papers';
import { PastPapersFrame, PastPapersView } from '@/features/learner/exam/PastPapersView';
import { usePracticePapers, usePracticeRecord, useSavePracticePaper } from '@/lib/learning/queries';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

/**
 * Inventory 22 (list): past exam papers to solve with instant marking, each opening in the exam simulator,
 * with the learner's saved papers and their own practice record.
 */
export default function PastPapersScreen() {
  const mock = mockData();
  return <PastPapersFrame>{mock ? <SamplePastPapers m={mock} /> : <LivePastPapers />}</PastPapersFrame>;
}

function LivePastPapers() {
  const papers = usePracticePapers();
  const record = usePracticeRecord();
  const save = useSavePracticePaper();
  const [saveError, setSaveError] = useState<string | null>(null);
  const rows = useMemo(() => pastPaperRows(papers.data ?? []), [papers.data]);
  const onSave = (row: PastPaperRow) =>
    save.mutate(
      { id: Number(row.id), on: !row.saved },
      {
        onSuccess: () => setSaveError(null),
        onError: (e) => setSaveError(e.message),
      },
    );
  return <PastPapersView rows={rows} status={status(papers, rows.length)} record={record.data} onSave={onSave} saveError={saveError} />;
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

/** The design preview: the sample papers, saved on this screen only, and the sample record. */
function SamplePastPapers({ m }: { m: MockData }) {
  const [saved, setSaved] = useState<readonly string[]>(m.learner.savedPastPapers);
  const rows = m.learner.pastPapers.map((p) => ({ id: p.id, exam: p.exam, subject: p.subject, year: p.year, paper: p.paper, minutes: p.minutes, marks: p.marks, board: p.board, saved: saved.includes(p.id), kind: null }));
  const onSave = (row: PastPaperRow) => setSaved((was) => (row.saved ? was.filter((id) => id !== row.id) : [...was, row.id]));
  return (
    <>
      <Badge label="Design preview · sample data" tone="info" />
      <PastPapersView rows={rows} record={m.learner.pastPaperRecord} onSave={onSave} />
    </>
  );
}
