import { useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';

import { Choice, Choices, FORM, FormCard, FormLabel, FormMessage, FormRow, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { itemHref, type LibraryItem, typeLabel } from '@/lib/library/library';
import { type ReviewSchool, useDecide, useReviewQueue, useSetSchoolReview } from '@/lib/library/queries';
import { decisionProblem, MAX_REVIEW_NOTE, placementLine, REVIEW_CHECKS, type ReviewCheck, type ReviewDecision } from '@/lib/library/review';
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
  const [problem, setProblem] = useState<string | null>(null);
  const href = item ? itemHref(item, API_URL) : null;

  const send = async (decision: ReviewDecision) => {
    if (!item) return;
    const message = decisionProblem(decision, checks, note);
    setProblem(message);
    if (message) return;
    const sent = await decide.submit({ id: item.id, body: { decision, checks, note: note.trim() } });
    if (sent.status !== 'done') return;
    onDecided(decision === 'approve' ? `Approved “${item.title}”. Learners now see it.` : `Asked for changes to “${item.title}”. Its author reads your note.`);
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
          <FormLabel>Checklist</FormLabel>
          <Choices multiple>
            {REVIEW_CHECKS.map((c) => (
              <Choice key={c.key} multiple label={c.label} on={checks.includes(c.key)} onPress={() => setChecks((now) => (now.includes(c.key) ? now.filter((k) => k !== c.key) : [...now, c.key]))} />
            ))}
          </Choices>
          <FormRow>
            <TextArea label="Note for the author" hint="Needed when you ask for changes: say what to change." value={note} onChangeText={setNote} maxLength={MAX_REVIEW_NOTE} />
          </FormRow>
          <FormMessage text={problem ?? decide.error?.message} />
          <PrimaryButton label="Approve and Publish" busy={decide.busy} onPress={() => send('approve')} />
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
  rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 220, gap: 3 },
  rule: { borderTopWidth: 1, borderTopColor: FORM.line },
  sheet: { gap: 10 },
  details: { gap: 6, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: FORM.line },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: FORM.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
