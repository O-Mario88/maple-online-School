/** The small boxes of Learners in your school: put a learner in a class, their sign-in badge, and badges to print. */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PageButton } from '@/features/learner/activity/parts';
import { CheckLine } from '@/features/public/for-teachers/apply/FormParts';
import { Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import { qrPath } from '@/lib/qr';
import { grouped } from '@/lib/school/badge-sheet';
import type { LearnersDesk, LearnerStream, NewBadge, SchoolLearner } from '@/lib/school/learners';
import { toast } from '@/lib/toast';

export const firstName = (name: string) => name.trim().split(/\s+/)[0];

export interface BoxProps {
  readonly desk: LearnersDesk;
  readonly learner: SchoolLearner;
  readonly onClose: () => void;
}

/** How full a class is and who has it. */
export function placesNote(s: LearnerStream): string {
  const taken = s.capacity === null ? `${s.enrolled} ${s.enrolled === 1 ? 'learner' : 'learners'}` : `${s.enrolled} of ${s.capacity} places taken`;
  return `${taken}.${s.teacher ? ` Class teacher: ${s.teacher}` : ''}`;
}

/** The subject classes ticked to begin with: the ones they are in, or those every learner of a new class takes. */
export function subjectsToBegin(s: LearnerStream | undefined, learner: SchoolLearner): number[] {
  if (!s) return [];
  return s.subject_classes.filter((c) => (learner.class_id === s.id ? learner.subject_classes.includes(c.id) : c.core)).map((c) => c.id);
}

export function PutInClassBox({ desk, learner, onClose }: BoxProps) {
  const streams = desk.page?.streams ?? [];
  const begin = streams.find((s) => s.id === learner.class_id) ?? (streams.length === 1 ? streams[0] : undefined);
  const [stream, setStream] = useState<LearnerStream | undefined>(begin);
  const [subjects, setSubjects] = useState<readonly number[]>(subjectsToBegin(begin, learner));
  const [problem, setProblem] = useState<string | null>(null);
  const choose = (key: string) => {
    const next = streams.find((s) => String(s.id) === key);
    setStream(next);
    setSubjects(subjectsToBegin(next, learner));
    setProblem(null);
  };
  const toggle = (id: number) => setSubjects((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]));
  const save = async () => {
    if (!stream) return setProblem('Choose the class.');
    const refused = await desk.putInClass(learner.id, stream.id, subjects);
    if (refused) return setProblem(refused);
    toast(`${learner.name} is in ${stream.name}.`);
    onClose();
  };
  if (streams.length === 0) {
    return (
      <Drawer visible title={`Put ${learner.name} in a class`} onClose={onClose}>
        <Text style={s.text}>Your school has no classes yet. Add them under Grade Streams on Academic Structure, then come back here.</Text>
        <PageButton label="Open Academic Structure" block onPress={() => router.push('/admin/academics')} />
      </Drawer>
    );
  }
  return (
    <Drawer visible title={`Put ${learner.name} in a class`} onClose={onClose}>
      <View style={s.field}>
        <SelectBox label="Class" showLabel value={String(stream?.id ?? '')} options={streams.map((x) => ({ key: String(x.id), label: x.name }))} onChange={choose} />
        {stream ? <Text style={s.text}>{placesNote(stream)}</Text> : null}
      </View>
      {stream && stream.subject_classes.length > 0 ? (
        <View>
          <Text style={s.label}>Subject classes they join</Text>
          {stream.subject_classes.map((c, i) => (
            <View key={c.id} style={[s.subject, i > 0 && s.line]}>
              <View style={s.grow}>
                <CheckLine label={c.name} checked={subjects.includes(c.id)} onPress={() => toggle(c.id)}>
                  {c.name}
                </CheckLine>
              </View>
              <Text style={s.text}>{c.teacher}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <Text style={s.text}>{`${firstName(learner.name)} sees the class’s work, timetable and squads as soon as you save.`}</Text>
      <Problem says={problem} />
      <PageButton label="Put in class" block onPress={save} />
    </Drawer>
  );
}

const QR_SIZE = 118;

/** A badge as it is printed: its QR code, its code and its PIN. */
function BadgeFace({ badge }: { badge: NewBadge }) {
  const qr = useMemo(() => qrPath(badge.badge), [badge.badge]);
  return (
    <View style={s.badge}>
      <View accessible accessibilityRole="image" accessibilityLabel="The badge’s QR code">
        <Svg width={QR_SIZE} height={QR_SIZE} viewBox={`0 0 ${qr.size} ${qr.size}`}>
          <Path d={qr.d} fill={Maple.navyDeep} />
        </Svg>
      </View>
      <View style={s.codes}>
        <Text style={s.text}>Code</Text>
        <Text style={s.code} selectable>
          {grouped(badge.badge)}
        </Text>
        <Text style={s.text}>PIN</Text>
        <Text style={[s.code, s.pin]} selectable>
          {badge.pin}
        </Text>
      </View>
    </View>
  );
}

interface PrintProps {
  readonly print: (badges: readonly NewBadge[]) => void;
}

export function BadgeBox({ desk, learner, onClose, print }: BoxProps & PrintProps) {
  const [made, setMade] = useState<NewBadge | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const who = firstName(learner.name);
  const make = async () => {
    const answer = await desk.makeBadge(learner);
    if (typeof answer === 'string') return setProblem(answer);
    setProblem(null);
    setMade(answer);
  };
  const takeAway = async () => {
    const refused = await desk.takeBadge(learner.id);
    if (refused) return setProblem(refused);
    toast(`${learner.name}’s badge no longer signs them in.`);
    onClose();
  };
  const note = made
    ? `${who} signs in on Classroom login with this code and PIN, with no email or password. Maple shows the PIN only now.`
    : learner.badge
      ? `${who} has a badge. Maple doesn’t keep its code or PIN, so if it is lost, make a new one: the old badge stops working.`
      : `${who} has no badge yet. A badge has a code and a PIN to sign in with on Classroom login, with no email or password.`;
  return (
    <Drawer visible title={`${learner.name}’s sign-in badge`} onClose={onClose}>
      <View style={s.note}>
        <Text style={s.text}>{note}</Text>
      </View>
      {made ? <BadgeFace badge={made} /> : null}
      <Problem says={problem} />
      {made ? (
        <PageButton label="Print this badge" icon="print" block onPress={() => print([made])} />
      ) : (
        <PageButton label={learner.badge ? 'Make a new badge' : 'Make a badge'} icon="qr" block onPress={make} />
      )}
      {made || learner.badge ? <PageButton label="Take the badge away" look="quiet" block onPress={takeAway} /> : null}
    </Drawer>
  );
}

const badgesOf = (n: number) => (n === 1 ? '1 badge' : `${n} badges`);

/** Badges for every learner with none: made once, then printed as often as the box stays open. */
export function PrintBadgesBox({ desk, onClose, print }: Omit<BoxProps, 'learner'> & PrintProps) {
  const [made, setMade] = useState<readonly NewBadge[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const cls = desk.page?.streams.find((x) => String(x.id) === desk.view.cls)?.name;
  const make = async () => {
    const { badges, problem: refused } = await desk.makeBadges();
    setMade(badges);
    setProblem(refused);
    if (badges.length === 0 && !refused) return setProblem(`Every learner${cls ? ` in ${cls}` : ''} has a badge. If one is lost, make a new one from the learner’s menu.`);
    if (badges.length > 0) print(badges);
  };
  return (
    <Drawer visible title="Print sign-in badges" onClose={onClose}>
      <View style={s.note}>
        <Text style={s.text}>
          {made.length > 0
            ? `${badgesOf(made.length)} made. Maple shows the PINs only now, so keep the sheet until every badge is given out.`
            : `Maple makes a code and PIN for each learner${cls ? ` in ${cls}` : ''} who has no badge, on one sheet to print. Badges already given out keep working.`}
        </Text>
      </View>
      <Problem says={problem} />
      {made.length > 0 ? (
        <PageButton label="Print the sheet again" icon="print" block onPress={() => print(made)} />
      ) : (
        <PageButton label="Make and print badges" icon="print" block onPress={make} />
      )}
    </Drawer>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  field: { gap: Space.xs },
  label: { ...TypeScale.body, fontWeight: '600', color: Maple.navy },
  text: { ...TypeScale.bodySecondary, color: Maple.body },
  subject: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xs },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  badge: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.white },
  codes: { flex: 1, minWidth: 0, gap: Space.xxs },
  code: { fontSize: 19, lineHeight: 26, fontWeight: '700', letterSpacing: 1.5, color: Maple.navyDeep },
  pin: { fontSize: 22, lineHeight: 30, letterSpacing: 8 },
});
