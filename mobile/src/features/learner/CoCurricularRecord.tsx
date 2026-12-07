/**
 * The co-curricular record in a learner's portfolio and on a parent's Academics page (docs/curriculum-ncdc.md section
 * 14, N8b): the activities the learner belongs to, when they meet and who their patrons are, and what the patrons wrote
 * each term in the words of NCDC's co-curricular guideline. It is shown as written and never as a score. A learner may
 * join an activity open to their class from here; a parent only reads.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Button, Card, ErrorText, Loading, Row, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { dayMonthYear } from '@/lib/format/dates';
import {
  kindLine,
  learnerEmptyLine,
  meetsLine,
  patronsLine,
  type CoLearnerActivity,
  type CoLearnerRecord,
  type CoTermRecord,
} from '@/lib/school/cocurricular';
import { useJoinActivity, useLearnerCoCurricular } from '@/lib/school/cocurricular-queries';
import { toast } from '@/lib/toast';

const SUBTITLE = 'What patrons write each term, in the words of NCDC’s co-curricular guideline. It is never a score.';

/** The whole record for the signed-in learner, or for each of a parent's approved children; nothing for anyone else. */
export function CoCurricularRecord() {
  const view = useLearnerCoCurricular();
  if (view.isPending) return <Loading label="Loading the co-curricular record" />;
  if (view.isError) {
    return (
      <Card title="Co-curricular record" icon="flag">
        <ErrorText message={view.error.message} />
      </Card>
    );
  }
  const { can_join: canJoin, learners } = view.data;
  if (learners.length === 0) return null;
  return (
    <Card title="Co-curricular record" subtitle={SUBTITLE} icon="flag">
      {learners.map((l) => (
        <LearnerPart key={l.id} learner={l} canJoin={canJoin} />
      ))}
    </Card>
  );
}

function LearnerPart({ learner, canJoin }: { learner: CoLearnerRecord; canJoin: boolean }) {
  const open = canJoin ? learner.open : [];
  const schools = new Set([...learner.activities, ...open].map((a) => a.school_name));
  const withSchool = schools.size > 1;
  return (
    <View style={st.learner}>
      {canJoin ? null : <Type role="label">{learner.name}</Type>}
      {learner.activities.length === 0 ? <Body muted>{learnerEmptyLine({ canJoin, name: learner.name, open: open.length })}</Body> : null}
      {learner.activities.map((a) => (
        <ActivityPart key={a.id} activity={a} withSchool={withSchool} />
      ))}
      {open.length > 0 ? <OpenPart open={open} withSchool={withSchool} /> : null}
    </View>
  );
}

/** "Club · Environment and sustainability · Wednesdays, 3:00 – 4:00 pm · Patron: Sarah N.", with the school when a
 * learner belongs to more than one. */
function activityLine(a: CoLearnerActivity, withSchool: boolean): string {
  return [withSchool ? a.school_name : '', kindLine(a), meetsLine(a), patronsLine(a.patrons)].filter(Boolean).join(' · ');
}

function ActivityPart({ activity: a, withSchool }: { activity: CoLearnerActivity; withSchool: boolean }) {
  return (
    <View style={st.activity}>
      <Row
        icon="flag"
        title={a.name}
        detail={activityLine(a, withSchool)}
        badge={a.member ? undefined : <Badge label="No longer a member" />}
      />
      {a.records.length === 0 ? (
        <View style={st.term}>
          <Type role="meta" tone="muted">
            No term record yet. The patron describes each member once a term.
          </Type>
        </View>
      ) : null}
      {a.records.map((r) => (
        <TermPart key={r.term_id} record={r} />
      ))}
    </View>
  );
}

function TermPart({ record: r }: { record: CoTermRecord }) {
  return (
    <View style={st.term}>
      <Type role="label">{r.term_name}</Type>
      <View style={st.words}>
        {r.words.map((w) => (
          <Badge key={w.area} label={`${w.label}: ${w.word}`} tone="info" />
        ))}
      </View>
      {r.comment ? <Body>{`“${r.comment}”`}</Body> : null}
      <Type role="meta" tone="muted">
        {[r.assessed_by ? `Written by ${r.assessed_by}` : 'Written by the patron', dayMonthYear(r.assessed_at)].join(' · ')}
      </Type>
    </View>
  );
}

/** The activities at the learner's school open to their class; joining takes a second tap, as only a patron can undo it. */
function OpenPart({ open, withSchool }: { open: readonly CoLearnerActivity[]; withSchool: boolean }) {
  const join = useJoinActivity();
  const [asked, setAsked] = useState<number | null>(null);

  const press = async (a: CoLearnerActivity) => {
    if (asked !== a.id) return setAsked(a.id);
    const done = await join.submit(a.id);
    setAsked(null);
    if (done.status === 'failed') toast(done.error.message);
    if (done.status === 'done') toast(`You joined ${a.name}. Its patron now sees you on the members list.`);
  };

  return (
    <View style={st.open}>
      <Type role="label">Open to your class</Type>
      {open.map((a) => (
        <View key={a.id} style={st.openRow}>
          <View style={st.grow}>
            <Type role="bodySecondary">{a.name}</Type>
            <Type role="meta" tone="muted">
              {activityLine(a, withSchool)}
            </Type>
          </View>
          <Button
            label={asked === a.id ? 'Tap again to join' : 'Join'}
            variant={asked === a.id ? 'primary' : 'secondary'}
            size="compact"
            busy={join.busy && asked === a.id}
            onPress={() => press(a)}
          />
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  learner: { gap: Space.sm },
  activity: { gap: Space.xs },
  term: {
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  words: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  open: { gap: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0, gap: 2 },
});
