/** Two boxes of Learners in your school that end something: a parent's link to a learner, and a learner's place at the school. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { CheckLine, Radios } from '@/features/public/for-teachers/apply/FormParts';
import { Drawer, Problem } from '@/features/teacher/marking/marking-parts';
import { dayMonthYear, schoolDay } from '@/lib/format/dates';
import type { Departure } from '@/lib/school/learners';
import { toast } from '@/lib/toast';

import { DayBox } from '../kit/DayBox';
import { type BoxProps, firstName } from './LearnerBoxes';

const MAX_REASON = 1000;
const MAX_SCHOOL = 200;
const KINDS = [
  { key: 'transfer', label: 'To another school' },
  { key: 'left', label: 'Leaving school' },
] as const;

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

export function EndLinkBox({ desk, learner, onClose }: BoxProps) {
  const [chosen, setChosen] = useState(learner.parents[0]);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const parent = firstName(chosen.name);
  const who = firstName(learner.name);
  const end = async () => {
    if (!reason.trim()) return setProblem('Say why the link is ending.');
    const refused = await desk.endLink(chosen.link_id, reason.trim());
    if (refused) return setProblem(refused);
    toast(`${chosen.name} is no longer linked to ${learner.name}.`);
    onClose();
  };
  return (
    <Drawer visible title="End a parent’s link" onClose={onClose}>
      <Text style={s.text}>{`${learner.name}’s linked parents. Choose whose link to end.`}</Text>
      <View accessibilityRole="radiogroup">
        {learner.parents.map((p) => {
          const on = p.link_id === chosen.link_id;
          return (
            <Tap key={p.link_id} role="radio" checked={on} label={p.name} onPress={() => setChosen(p)} style={s.parent}>
              <View style={[s.ring, on && s.ringOn]}>{on ? <View style={s.dot} /> : null}</View>
              <View style={s.grow}>
                <Text style={s.name}>{p.name}</Text>
                <Text style={s.text}>{`${sentence(p.relationship)} · linked ${dayMonthYear(p.linked_at)}`}</Text>
              </View>
            </Tap>
          );
        })}
      </View>
      <TextBox label="Reason" tall value={reason} onChangeText={setReason} maxLength={MAX_REASON} />
      <View style={[s.note, s.warning]}>
        <Text style={[s.text, s.warningText]}>
          {`${parent} stops seeing ${who}’s marks, attendance and messages at once. The reason is kept, and ${parent} is told that the school ended the link.`}
        </Text>
      </View>
      <Problem says={problem} />
      <PageButton label="End the link" look="danger" block onPress={end} />
    </Drawer>
  );
}

/** What is recorded of a learner's leaving: "Ruth’s last day is 12 Jan 2027. They are going to Gulu High School." */
export function leavingNote(name: string, d: Departure): string {
  const where = d.new_school ? ` They ${d.ended ? 'moved' : 'are moving'} to ${d.new_school}.` : '';
  return d.ended
    ? `${firstName(name)}’s last day was ${dayMonthYear(d.last_day)}.${where} Their marks, report cards and work are kept.`
    : `${firstName(name)}’s last day is ${dayMonthYear(d.last_day)}.${where} Until it is over, they stay in ${d.class || 'the school'}.`;
}

export function LeaveBox({ desk, learner, onClose }: BoxProps) {
  if (learner.departure) return <RecordedBox desk={desk} learner={learner} departure={learner.departure} onClose={onClose} />;
  return <NewLeavingBox desk={desk} learner={learner} onClose={onClose} />;
}

function NewLeavingBox({ desk, learner, onClose }: BoxProps) {
  const [kind, setKind] = useState<Departure['kind']>('transfer');
  const [newSchool, setNewSchool] = useState('');
  const [lastDay, setLastDay] = useState(() => schoolDay(new Date()));
  const [reason, setReason] = useState('');
  const [letter, setLetter] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const who = firstName(learner.name);
  const end = async () => {
    if (!reason.trim()) return setProblem(`Say why ${who} is leaving.`);
    const answer = await desk.leave(learner.id, { kind, newSchool: kind === 'transfer' ? newSchool.trim() : '', lastDay, reason: reason.trim() });
    if (typeof answer === 'string') return setProblem(answer);
    toast(answer.ended ? `${learner.name}’s place at the school has ended.` : `${learner.name}’s last day is ${dayMonthYear(answer.last_day)}.`);
    if (letter) {
      const refused = await desk.letter(learner);
      if (refused) toast(`The letter didn’t save. ${refused} It is still under Transfer or withdraw.`);
    }
    onClose();
  };
  return (
    <Drawer visible title={`Transfer or withdraw ${learner.name}`} onClose={onClose}>
      <Radios choices={KINDS} value={kind} onChange={setKind} />
      {kind === 'transfer' ? <TextBox label="New school (optional)" value={newSchool} onChangeText={setNewSchool} maxLength={MAX_SCHOOL} /> : null}
      <DayBox label="Last day at the school" value={lastDay} onChange={setLastDay} />
      <TextBox label="Reason" tall value={reason} onChangeText={setReason} maxLength={MAX_REASON} />
      <View style={s.note}>
        <Text style={s.text}>
          {`${who} leaves ${learner.class || 'the school'}, its squads and its registers from that day. Marks, report cards and work stay in the school’s records, and ${who} keeps their own copy.`}
        </Text>
      </View>
      <CheckLine label={`Make a transfer letter with ${who}’s report cards`} checked={letter} onPress={() => setLetter((on) => !on)}>
        {`Make a transfer letter with ${who}’s report cards`}
      </CheckLine>
      <Problem says={problem} />
      <PageButton label={`End ${who}’s place at the school`} look="danger" block onPress={end} />
    </Drawer>
  );
}

/** A last day already recorded: its letter, and a way back from it. */
function RecordedBox({ desk, learner, departure, onClose }: BoxProps & { readonly departure: Departure }) {
  const [problem, setProblem] = useState<string | null>(null);
  const who = firstName(learner.name);
  const download = async () => setProblem(await desk.letter(learner));
  const keep = async () => {
    const refused = await desk.keep(learner.id);
    if (refused) return setProblem(refused);
    toast(departure.ended ? `${learner.name} is back at the school. Put them in a class.` : `${learner.name} stays at the school.`);
    onClose();
  };
  return (
    <Drawer visible title={`Transfer or withdraw ${learner.name}`} onClose={onClose}>
      <View style={s.note}>
        <Text style={s.text}>{leavingNote(learner.name, departure)}</Text>
      </View>
      <Problem says={problem} />
      <PageButton label="Save the letter" icon="download" block onPress={download} />
      <PageButton label={departure.ended ? `Take ${who} back` : `Keep ${who} at the school`} look="quiet" block onPress={keep} />
    </Drawer>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  text: { ...TypeScale.bodySecondary, color: Maple.body },
  name: { ...TypeScale.body, fontWeight: '600', color: Maple.navy },
  parent: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ControlHeight.touch, paddingVertical: Space.xs },
  ring: { width: 20, height: 20, borderRadius: Radii.pill, borderWidth: 1.5, borderColor: Maple.borderStrong, alignItems: 'center', justifyContent: 'center' },
  ringOn: { borderColor: Maple.blue },
  dot: { width: 10, height: 10, borderRadius: Radii.pill, backgroundColor: Maple.blue },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  warning: { backgroundColor: Maple.warningSoft },
  warningText: { color: Maple.warningText },
});
