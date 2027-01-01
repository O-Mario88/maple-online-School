import { useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Choice, Choices, FORM, FormCard, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { itemHref, type LibraryItem, typeLabel } from '@/lib/library/library';
import { type ReviewSchool, useDecide, useReviewQueue, useSetSchoolReview } from '@/lib/library/queries';
import {
  approveLabel,
  checksFor,
  decidedMessage,
  decisionProblem,
  MAX_CONFORMITY,
  MAX_CONTENT,
  MAX_REVIEW_NOTE,
  placementLine,
  reviewLine,
  type ReviewCheck,
  type ReviewDecision,
  type ScoreDraft,
  scoreInput,
  STAGES,
  stageStep,
} from '@/lib/library/review';
import { libraryReviewSchools } from '@/lib/roles';
import { onDay } from '@/lib/school/offerings';

/** Who sees an item: its school's library, or every Maple learner. */
function audience(item: LibraryItem, schools: readonly ReviewSchool[]): string {
  if (item.visibility_scope === 'global') return 'All Maple learners';
  const school = schools.find((s) => s.id === item.owner_institution);
  return school ? `${school.name} library` : 'A school library';
}

/**
 * Library › Academic Review (§46, docs/curriculum-cbc.md 6c): for a school's headteacher, deputy and director of
 * studies, whether the school reviews its library and the items waiting; for Maple's administrators, items for every
 * learner. Nobody else is asked, and the server refuses them.
 */
export function LibraryReview() {
  const me = useMe();
  const schools = me.data ? libraryReviewSchools(me.data.memberships) : [];
  const admin = me.data?.role === 'admin';
  const reviews = admin || schools.length > 0;
  const queue = useReviewQueue(reviews);
  const [open, setOpen] = useState<LibraryItem | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!reviews) return null;
  const items = queue.data?.items ?? [];
  const reviewSchools = queue.data?.schools ?? [];

  return (
    <FormCard title="Academic Review">
      <Text style={styles.body}>Check each item against the curriculum and the checklist before learners see it.</Text>
      {queue.isPending ? <ActivityIndicator color={FORM.blue} accessibilityLabel="Loading the items waiting for review" /> : null}
      <FormMessage text={queue.error?.message} />
      {reviewSchools.map((s) => (
        <SchoolSetting key={s.id} school={s} />
      ))}
      {items.length > 0 ? <FormLabel>{items.length === 1 ? '1 item waiting' : `${items.length} items waiting`}</FormLabel> : null}
      {queue.data && items.length === 0 ? <Text style={styles.body}>Nothing waits for your review.</Text> : null}
      {items.map((item, i) => (
        <View key={item.id} style={[styles.row, i > 0 && styles.rule]}>
          <View style={styles.rowText}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.muted}>
              {typeLabel(item.content_type)} · {audience(item, reviewSchools)} · Added by {item.uploader_name || 'a teacher'}
            </Text>
            <Text style={styles.muted}>{placementLine(item)}</Text>
            {stageLine(item) ? <Text style={styles.stageLine}>{stageLine(item)}</Text> : null}
          </View>
          <OutlineButton label="Review" accessibilityLabel={`Review ${item.title}`} onPress={() => setOpen(item)} />
        </View>
      ))}
      <FormMessage text={done} good />
      <ReviewSheet
        key={open?.id ?? 'none'}
        item={open}
        where={open ? audience(open, reviewSchools) : ''}
        onClose={() => setOpen(null)}
        onDecided={(message) => {
          setOpen(null);
          setDone(message);
        }}
      />
    </FormCard>
  );
}

/** Whether a school reviews its library before learners see it, and who decided. */
function SchoolSetting({ school }: { school: ReviewSchool }) {
  const set = useSetSchoolReview();
  const decided = school.set_by_name ? `Set by ${school.set_by_name}${onDay(school.set_at)}.` : 'Teachers’ items publish straight away until you choose.';
  return (
    <View style={styles.setting}>
      <FormLabel>{`${school.name} library`}</FormLabel>
      <Choices>
        <Choice label="Review before learners see it" on={school.required} onPress={() => void set.submit({ school: school.id, required: true })} />
        <Choice label="Publish straight away" on={!school.required} onPress={() => void set.submit({ school: school.id, required: false })} />
      </Choices>
      <Text style={styles.muted}>{decided} Items the headteacher, deputy and director of studies add always publish straight away.</Text>
      <FormMessage text={set.error?.message} />
    </View>
  );
}

/** "Stage 2 of 4 · Quality Assurance" for a Maple book in its four-stage review. */
function stageLine(item: LibraryItem): string | null {
  const step = stageStep(item);
  return step ? `Stage ${step.number} of ${step.of} · ${step.label}` : null;
}

/** The four stages of a Maple book's review, the passed ones ticked and the current one marked. */
function StageSteps({ item }: { item: LibraryItem }) {
  const step = stageStep(item);
  if (!step) return null;
  return (
    <View style={styles.steps} accessibilityRole="list" accessibilityLabel={`Stage ${step.number} of ${step.of}, ${step.label}`}>
      {STAGES.map((s, i) => {
        const passed = i + 1 < step.number;
        const current = i + 1 === step.number;
        return (
          <View key={s.key} style={[styles.step, passed && styles.stepPassed, current && styles.stepCurrent]}>
            <Text style={[styles.stepNumber, current && styles.stepNumberCurrent]}>{passed ? '✓' : i + 1}</Text>
            <Text style={[styles.stepLabel, current && styles.stepLabelCurrent]}>{s.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** The earlier stages' decisions on a Maple book, with each reviewer's note. */
function StageHistory({ item }: { item: LibraryItem }) {
  if (item.stage_reviews.length === 0) return null;
  return (
    <View style={styles.history}>
      <FormLabel>Earlier decisions</FormLabel>
      {item.stage_reviews.map((r, i) => (
        <View key={`${r.reviewed_at}-${i}`} style={[styles.historyRow, i > 0 && styles.rule]}>
          <Text style={styles.body}>{reviewLine(r)}</Text>
          {r.note ? <Text style={styles.muted}>“{r.note}”</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Quality assurance's score: conformity to the specification out of 40, content and presentation out of 60. */
function ScoreSheet({ score, onChange }: { score: ScoreDraft; onChange: (next: ScoreDraft) => void }) {
  const sent = scoreInput('quality_assurance', score).score;
  return (
    <View style={styles.score}>
      <FormLabel>Score sheet</FormLabel>
      <Text style={styles.muted}>Kept with the review as advice for the stages after it; it doesn’t decide the stage.</Text>
      <FormRow>
        <Input label={`Conformity (out of ${MAX_CONFORMITY})`} value={score.conformity} onChangeText={(conformity) => onChange({ ...score, conformity })} keyboardType="number-pad" maxLength={2} />
        <Input label={`Content and presentation (out of ${MAX_CONTENT})`} value={score.content} onChangeText={(content) => onChange({ ...score, content })} keyboardType="number-pad" maxLength={2} />
      </FormRow>
      <Text style={styles.scoreTotal}>{sent ? `Total ${sent.conformity + sent.content} out of 100` : 'Total — out of 100'}</Text>
    </View>
  );
}

interface SheetProps {
  item: LibraryItem | null;
  where: string;
  onClose: () => void;
  onDecided: (message: string) => void;
}

/** One item: what it is and where it fits, the checklist, a note, then approve or ask for changes. */
function ReviewSheet({ item, where, onClose, onDecided }: SheetProps) {
  const decide = useDecide();
  const [checks, setChecks] = useState<ReviewCheck[]>([]);
  const [note, setNote] = useState('');
  const [score, setScore] = useState<ScoreDraft>({ conformity: '', content: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const href = item ? itemHref(item, API_URL) : null;

  const send = async (decision: ReviewDecision) => {
    if (!item) return;
    const stage = item.review_stage;
    const message = decisionProblem(decision, checks, note, stage, score);
    setProblem(message);
    if (message) return;
    const scored = decision === 'approve' ? scoreInput(stage, score) : {};
    const sent = await decide.submit({ id: item.id, body: { decision, checks, note: note.trim(), ...scored } });
    if (sent.status !== 'done') return;
    onDecided(decidedMessage(item, decision));
  };

  return (
    <FormSheet visible={item !== null} title="Review an Item" onClose={onClose}>
      {item ? (
        <View style={styles.sheet}>
          <View style={styles.details}>
            <Text style={styles.sheetTitle}>{item.title}</Text>
            <Text style={styles.muted}>
              {typeLabel(item.content_type)} · {where} · Added by {item.uploader_name || 'a teacher'}
            </Text>
            <Text style={styles.body}>{placementLine(item)}</Text>
            {item.curriculum_version ? <Text style={styles.muted}>Curriculum: {item.curriculum_version}</Text> : null}
            {item.outcomes.map((o) => (
              <Text key={o.id} style={styles.body}>
                • {o.description}
              </Text>
            ))}
            {item.description ? <Text style={styles.body}>{item.description}</Text> : null}
            {href ? (
              <View style={styles.actions}>
                <OutlineButton label="Open the Item" accessibilityLabel={`Open ${item.title}`} onPress={() => void Linking.openURL(href)} />
              </View>
            ) : null}
          </View>
          <StageSteps item={item} />
          <StageHistory item={item} />
          <FormLabel>{stageStep(item) ? `${stageStep(item)?.label} checklist` : 'Checklist'}</FormLabel>
          <Choices multiple>
            {checksFor(item).map((c) => (
              <Choice key={c.key} multiple label={c.label} on={checks.includes(c.key)} onPress={() => setChecks((now) => (now.includes(c.key) ? now.filter((k) => k !== c.key) : [...now, c.key]))} />
            ))}
          </Choices>
          {item.review_stage === 'quality_assurance' ? <ScoreSheet score={score} onChange={setScore} /> : null}
          <FormRow>
            <TextArea
              label="Note for the author"
              hint={item.review_stage ? 'Needed when you return it: say what to change. The next stage reads it too.' : 'Needed when you ask for changes: say what to change.'}
              value={note}
              onChangeText={setNote}
              maxLength={MAX_REVIEW_NOTE}
            />
          </FormRow>
          <FormMessage text={problem ?? decide.error?.message} />
          <PrimaryButton label={approveLabel(item.review_stage)} busy={decide.busy} onPress={() => send('approve')} />
          <View style={styles.actions}>
            <OutlineButton label="Request Changes" onPress={() => send('request_changes')} />
          </View>
        </View>
      ) : null}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 13.5, lineHeight: 20, color: FORM.body },
  muted: { fontSize: 12.5, lineHeight: 18, color: FORM.body },
  title: { fontSize: 14.5, fontWeight: '700', color: FORM.ink },
  setting: { gap: 6, paddingBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingVertical: 10 },
  rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 220, gap: 3 },
  rule: { borderTopWidth: 1, borderTopColor: FORM.line },
  sheet: { gap: 10 },
  details: { gap: 6, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: FORM.line },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: FORM.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stageLine: { fontSize: 12.5, lineHeight: 18, fontWeight: '700', color: Maple.warningText },
  steps: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  stepPassed: { borderColor: Maple.successSoft, backgroundColor: Maple.successSoft },
  stepCurrent: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  stepNumber: { fontSize: 12, fontWeight: '800', color: Maple.secondary },
  stepNumberCurrent: { color: Maple.blue },
  stepLabel: { fontSize: 12.5, fontWeight: '600', color: Maple.secondary },
  stepLabelCurrent: { color: Maple.navy, fontWeight: '800' },
  history: { gap: 4 },
  historyRow: { gap: 2, paddingVertical: 6 },
  score: { gap: 6, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: FORM.line, backgroundColor: Maple.subtle },
  scoreTotal: { fontSize: 14, fontWeight: '800', color: FORM.ink },
});
