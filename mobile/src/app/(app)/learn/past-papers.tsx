import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking } from 'react-native';

import { Button, EmptyState, ErrorText, Loading } from '@/components/ui';
import { allRows, MAPLE_BOARD, MAPLE_KIND, type PastPaperRow } from '@/features/learner/exam/past-papers';
import { PastPapersFrame, PastPapersView } from '@/features/learner/exam/PastPapersView';
import { schoolPaperLink, usePracticePapers, usePracticeRecord, useSavePracticePaper, useSaveSchoolPaper, useSchoolPapers } from '@/lib/learning/queries';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

/**
 * Inventory 22 (list): past exam papers to solve with instant marking, each opening in the exam simulator,
 * with the papers their teachers uploaded, their saved papers and their own practice record.
 */
export default function PastPapersScreen() {
  const mock = mockData();
  return <PastPapersFrame>{mock ? <SamplePastPapers m={mock} /> : <LivePastPapers />}</PastPapersFrame>;
}

function LivePastPapers() {
  // A card that names a subject's papers opens them (?subject=Chemistry).
  const { subject } = useLocalSearchParams<{ subject?: string }>();
  const papers = usePracticePapers();
  const record = usePracticeRecord();
  const uploaded = useSchoolPapers();
  const save = useSavePracticePaper();
  const saveUploaded = useSaveSchoolPaper();
  const [saveError, setSaveError] = useState<string | null>(null);
  const rows = useMemo(() => allRows(papers.data ?? [], uploaded.data ?? []), [papers.data, uploaded.data]);
  const onSave = (row: PastPaperRow) =>
    (row.uploaded === undefined ? save : saveUploaded).mutate(
      { id: row.uploaded ?? Number(row.id), on: !row.saved },
      {
        onSuccess: () => setSaveError(null),
        onError: (e) => setSaveError(e.message),
      },
    );
  const onRead = (row: PastPaperRow) => {
    if (row.uploaded === undefined) return;
    schoolPaperLink(row.uploaded)
      .then((url) => Linking.openURL(url))
      .then(() => setSaveError(null))
      .catch((e: unknown) => setSaveError(e instanceof Error ? e.message : 'Could not open that paper.'));
  };
  return <PastPapersView key={subject ?? ''} rows={rows} status={status(papers, rows.length)} record={record.data} onSave={onSave} onRead={onRead} subject={subject} saveError={saveError ?? uploaded.error?.message ?? null} />;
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
  const rows = m.learner.pastPapers.map((p) => ({ id: p.id, exam: p.exam, subject: p.subject, year: p.year, paper: p.paper, minutes: p.minutes, marks: p.marks, board: MAPLE_BOARD, saved: saved.includes(p.id), kind: MAPLE_KIND }));
  const onSave = (row: PastPaperRow) => setSaved((was) => (row.saved ? was.filter((id) => id !== row.id) : [...was, row.id]));
  return (
<PastPapersView rows={rows} record={m.learner.pastPaperRecord} onSave={onSave} />
  );
}
