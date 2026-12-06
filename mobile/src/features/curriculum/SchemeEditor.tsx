import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui';
import { FORM, FormCard, FormMessage, FormRow, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import {
  blankWeek,
  MAX_SCHEME_NOTE,
  reviewProblem,
  SCHEME_NOTICE,
  type Scheme,
  type SchemeReviewDecision,
  type SchemeWeekInput,
  STATUS,
  toWeekInputs,
  weeksProblem,
} from '@/lib/curriculum/schemes';
import { useDeleteScheme, usePlanLesson, useReviewScheme, useSaveWeeks, useScheme, useSubmitScheme } from '@/lib/curriculum/schemes-queries';
import { onDay } from '@/lib/school/offerings';

import { LessonPlanSheet } from './LessonPlanSheet';
import { WeekCard } from './SchemeWeek';

const MAX_WEEKS = 40;

/** A scheme of work opened on the Curriculum page (?scheme=): its weeks, then submitting, approving and planning. */
export function SchemeEditor({ id, onBack }: { id: number; onBack: () => void }) {
  const scheme = useScheme(id);
  const [message, setMessage] = useState<string | null>(null);
  const [plan, setPlan] = useState<number | null>(null);

  if (scheme.isPending) return <ActivityIndicator color={FORM.blue} accessibilityLabel="Opening the scheme of work" />;
  if (scheme.isError) {
    return (
      <FormCard title="Scheme of Work">
        <FormMessage text={scheme.error.message} />
        <View style={styles.actions}>
          <OutlineButton label="Try Again" onPress={() => void scheme.refetch()} />
          <OutlineButton label="Back to Curriculum" onPress={onBack} />
        </View>
      </FormCard>
    );
  }
  const s = scheme.data;
  return (
    <View style={styles.page}>
      <SchemeHeader scheme={s} onBack={onBack} />
      {/* A saved scheme comes back with a new updated_at, which starts the weeks afresh from what the server kept. */}
      <SchemeBody key={s.updated_at} scheme={s} message={message} onMessage={setMessage} onOpenPlan={setPlan} onDeleted={onBack} />
      {s.can_review ? <ReviewCard scheme={s} onReviewed={setMessage} /> : null}
      <LessonPlanSheet id={plan} onClose={() => setPlan(null)} />
    </View>
  );
}

function dateOf(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Whose scheme, for which term, class and subject, where it stands and the last review. */
function SchemeHeader({ scheme, onBack }: { scheme: Scheme; onBack: () => void }) {
  const status = STATUS[scheme.status];
  const review = scheme.review;
  return (
    <FormCard title={`${scheme.class_name} ${scheme.subject_name}`}>
      <View style={styles.titleRow}>
        <Badge label={status.label} tone={status.tone} />
        <Text style={styles.muted}>
          {scheme.term_name} · {dateOf(scheme.term_start)} to {dateOf(scheme.term_end)}
        </Text>
      </View>
      <Text style={styles.muted}>
        {scheme.school_name} · Written by {scheme.author_name}
        {scheme.submitted_at && scheme.status !== 'draft' ? ` · Submitted${onDay(scheme.submitted_at)}` : ''}
      </Text>
      {review ? (
        <View style={styles.review}>
          <Text style={styles.reviewTitle}>
            {review.decision === 'approve' ? `Approved by ${review.by}${onDay(review.at)}.` : `Changes requested by ${review.by}${onDay(review.at)}.`}
          </Text>
          {review.note ? <Text style={styles.body}>{review.note}</Text> : null}
        </View>
      ) : null}
      <Text style={styles.muted}>{SCHEME_NOTICE}</Text>
      <View style={styles.actions}>
        <OutlineButton label="Back to Curriculum" onPress={onBack} />
      </View>
    </FormCard>
  );
}

interface Row {
  key: string;
  week: SchemeWeekInput;
}

interface BodyProps {
  scheme: Scheme;
  message: string | null;
  onMessage: (message: string | null) => void;
  onOpenPlan: (plan: number) => void;
  onDeleted: () => void;
}

/** The weeks, kept here while the author changes them, and what can be done with the scheme. */
function SchemeBody({ scheme, message, onMessage, onOpenPlan, onDeleted }: BodyProps) {
  const saved = useMemo(() => toWeekInputs(scheme.weeks), [scheme.weeks]);
  const [rows, setRows] = useState<Row[]>(() => saved.map((week, i) => ({ key: `w${week.id ?? i}`, week })));
  const added = useRef(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = useSaveWeeks(scheme.id);
  const submit = useSubmitScheme(scheme.id);
  const remove = useDeleteScheme(scheme.id);
  const planLesson = usePlanLesson(scheme.id);

  const weeks = rows.map((r) => r.week);
  const dirty = JSON.stringify(weeks) !== JSON.stringify(saved);
  const lessonsOf = (week: SchemeWeekInput) => scheme.weeks.find((w) => w.id === week.id)?.lessons ?? [];
  const lessonCount = scheme.weeks.reduce((n, w) => n + w.lessons.length, 0);
  const canSubmit = scheme.can_edit && !dirty && weeks.length > 0 && (scheme.status === 'draft' || scheme.status === 'changes_requested');
  const canPlan = scheme.can_edit && scheme.status === 'approved' && !dirty;

  const change = (key: string, week: SchemeWeekInput) => setRows((now) => now.map((r) => (r.key === key ? { key, week } : r)));
  const addWeek = () => {
    added.current += 1;
    setRows((now) => [...now, { key: `new${added.current}`, week: blankWeek(now.map((r) => r.week)) }]);
  };

  const saveWeeks = async () => {
    const found = weeksProblem(weeks);
    setProblem(found);
    if (found) return;
    onMessage(null);
    const sent = await save.submit(weeks);
    if (sent.status !== 'done') return;
    const backToDraft = scheme.status !== 'draft' && sent.value.status === 'draft';
    onMessage(backToDraft ? 'Saved. The weeks changed, so the scheme is a draft again: submit it for approval when it is ready.' : 'Saved.');
  };

  const submitScheme = async () => {
    onMessage(null);
    const sent = await submit.submit(undefined);
    if (sent.status !== 'done') return;
    onMessage(
      sent.value.status === 'approved'
        ? 'Approved. Nobody approves their own scheme, so yours is approved as you submit it.'
        : 'Submitted. Your school’s headteacher, deputy and director of studies can now approve it.',
    );
  };

  const plan = async (entry: number) => {
    const sent = await planLesson.submit(entry);
    if (sent.status === 'done') onOpenPlan(sent.value.id);
  };

  const deleteScheme = async () => {
    const sent = await remove.submit(undefined);
    if (sent.status === 'done') onDeleted();
  };

  return (
    <>
      {rows.length === 0 ? (
        <FormCard title="Weeks">
          <Text style={styles.body}>{scheme.can_edit ? 'No weeks yet. Add the first week of the term.' : 'This scheme has no weeks yet.'}</Text>
        </FormCard>
      ) : null}
      {rows.map((r) => (
        <WeekCard
          key={r.key}
          scheme={scheme}
          week={r.week}
          lessons={lessonsOf(r.week)}
          editable={scheme.can_edit}
          canPlan={canPlan}
          onChange={(week) => change(r.key, week)}
          onRemove={() => setRows((now) => now.filter((x) => x.key !== r.key))}
          onPlan={(entry) => void plan(entry)}
          onOpenPlan={onOpenPlan}
        />
      ))}
      <FormMessage text={planLesson.error?.message} />
      {scheme.can_edit ? (
        <FormCard title="Your Scheme">
          <Text style={styles.muted}>{statusNote(scheme, dirty)}</Text>
          {rows.length < MAX_WEEKS ? (
            <View style={styles.actions}>
              <OutlineButton label="Add Week" onPress={addWeek} />
            </View>
          ) : null}
          <FormMessage text={problem ?? save.error?.message ?? submit.error?.message ?? remove.error?.message} />
          <FormMessage text={message} good />
          {dirty ? <PrimaryButton label="Save Weeks" busy={save.busy} onPress={saveWeeks} /> : null}
          {canSubmit ? <PrimaryButton label="Submit for Approval" busy={submit.busy} onPress={submitScheme} /> : null}
          {lessonCount === 0 && !confirmDelete ? (
            <View style={styles.actions}>
              <OutlineButton label="Delete Scheme" onPress={() => setConfirmDelete(true)} />
            </View>
          ) : null}
          {confirmDelete ? (
            <View style={styles.confirm}>
              <Text style={styles.body}>Delete this scheme of work and its weeks? This cannot be undone.</Text>
              <View style={styles.actions}>
                <OutlineButton label="Delete" accessibilityLabel="Delete the scheme of work" onPress={() => void deleteScheme()} />
                <OutlineButton label="Keep It" onPress={() => setConfirmDelete(false)} />
              </View>
            </View>
          ) : null}
        </FormCard>
      ) : (
        <FormMessage text={message} good />
      )}
    </>
  );
}

function statusNote(scheme: Scheme, dirty: boolean): string {
  if (dirty) return 'You have changes that are not saved yet.';
  switch (scheme.status) {
    case 'submitted':
      return 'Waiting for approval. Changing the weeks returns it to a draft; changing only reflections does not.';
    case 'approved':
      return 'Approved. Plan lessons from its weeks. Changing the weeks returns it to a draft for approval again; reflections do not.';
    case 'changes_requested':
      return 'Make the changes your reviewer asked for, save, then submit it again.';
    default:
      return 'Plan each week, save, then submit it for approval. Lessons are planned once it is approved.';
  }
}

/** For the school's headteacher, deputy and director of studies: approve a colleague's submitted scheme or ask for changes. */
function ReviewCard({ scheme, onReviewed }: { scheme: Scheme; onReviewed: (message: string) => void }) {
  const review = useReviewScheme(scheme.id);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const send = async (decision: SchemeReviewDecision) => {
    const found = reviewProblem(decision, note);
    setProblem(found);
    if (found) return;
    const sent = await review.submit({ decision, note: note.trim() });
    if (sent.status !== 'done') return;
    onReviewed(decision === 'approve' ? `Approved. ${scheme.author_name} can now plan lessons from it.` : `Asked for changes. ${scheme.author_name} reads your note.`);
  };

  return (
    <FormCard title="Your Review">
      <Text style={styles.body}>Check that the weeks follow the curriculum, cover its outcomes and fit the term.</Text>
      <FormRow>
        <TextArea label="Note for the author" hint="Needed when you ask for changes: say what should change." value={note} onChangeText={setNote} maxLength={MAX_SCHEME_NOTE} />
      </FormRow>
      <FormMessage text={problem ?? review.error?.message} />
      <PrimaryButton label="Approve" busy={review.busy} onPress={() => send('approve')} />
      <View style={styles.actions}>
        <OutlineButton label="Request Changes" onPress={() => void send('request_changes')} />
      </View>
    </FormCard>
  );
}

const styles = StyleSheet.create({
  page: { gap: 16 },
  body: { fontSize: 13.5, lineHeight: 20, color: FORM.body },
  muted: { fontSize: 12.5, lineHeight: 18, color: FORM.body },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  review: { gap: 4, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: FORM.line },
  reviewTitle: { fontSize: 13.5, fontWeight: '700', color: FORM.ink },
  confirm: { gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
