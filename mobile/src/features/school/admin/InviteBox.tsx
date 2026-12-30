/** Invite a learner who already has a Maple account: they join when they, and a parent if they are under 18, say yes. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import type { LearnersDesk } from '@/lib/school/learners';
import { toast } from '@/lib/toast';

const MAX_EMAIL = 254;
const MAX_MESSAGE = 1000;

export function InviteBox({ desk, onClose }: { readonly desk: LearnersDesk; readonly onClose: () => void }) {
  const streams = desk.page?.streams ?? [];
  const [email, setEmail] = useState('');
  const [stream, setStream] = useState(streams.length === 1 ? String(streams[0].id) : '');
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  /** Changing what a message was about takes the message away. */
  const change = (set: (v: string) => void) => (v: string) => {
    set(v);
    setProblem(null);
  };
  const send = async () => {
    if (!email.trim()) return setProblem('Write the learner’s email.');
    if (!stream) return setProblem('Choose the class they would join.');
    const answer = await desk.invite({ email: email.trim(), stream: Number(stream), message: message.trim() });
    if (typeof answer === 'string') return setProblem(answer);
    toast(answer.needs_parent ? 'Invitation sent. They join when they and their parent have both agreed.' : 'Invitation sent. They join when they accept.');
    onClose();
  };
  return (
    <Drawer visible title="Invite a learner" onClose={onClose}>
      <Text style={s.text}>For a learner who already has a Maple account. They keep their own work, and join your school when they accept.</Text>
      <TextBox label="Learner’s email" icon="mail" value={email} onChangeText={change(setEmail)} maxLength={MAX_EMAIL} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="off" />
      <SelectBox label="Class they would join" showLabel value={stream} options={streams.map((x) => ({ key: String(x.id), label: x.name }))} onChange={change(setStream)} />
      {streams.length === 0 ? <Text style={s.text}>Your school has no classes yet. Add them under Grade Streams on Academic Structure first.</Text> : null}
      <TextBox label="Message (optional)" tall value={message} onChangeText={setMessage} maxLength={MAX_MESSAGE} />
      <View style={s.note}>
        <Text style={s.text}>A learner under 18 also needs their parent’s yes.</Text>
      </View>
      <Problem says={problem} />
      <PageButton label="Send invitation" block onPress={send} />
    </Drawer>
  );
}

const s = StyleSheet.create({
  text: { ...TypeScale.bodySecondary, color: Maple.body },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
});
