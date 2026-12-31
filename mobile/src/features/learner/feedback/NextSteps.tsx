/** What to do after reading the feedback: practise, ask the teacher, or book a class. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import { toast } from '@/lib/toast';

import { ChatSheet } from './ChatSheet';
import type { MarkedActions, MarkedPageData } from './marked';

function Quiet({ label, icon, onPress, style }: { label: string; icon: IconName; onPress: () => void; style: StyleProp<ViewStyle> }) {
  return (
    <Pressable style={[styles.quiet, style]} onPress={onPress} accessibilityRole="button">
      <Icon name={icon} size={20} color={Maple.blue} />
      <Text style={styles.quietText}>{label}</Text>
    </Pressable>
  );
}

export function NextSteps({ work, actions, onPractice, wide, phone }: { work: MarkedPageData; actions: MarkedActions; onPractice: () => void; wide: boolean; phone: boolean }) {
  const [writing, setWriting] = useState(false);
  const { practice, teacher, thread_id } = work;
  const open = (thread: number) => router.push({ pathname: '/messages/[id]', params: { id: String(thread) } });
  const send = async (body: string) => {
    const thread = await actions.message(body);
    setWriting(false);
    if (thread === null) toast(`Message sent to ${teacher.name}.`);
    else open(thread);
  };
  const book = () => {
    if (teacher.handle) router.push({ pathname: '/[handle]', params: { handle: `@${teacher.handle}` } });
    else {
      toast(`${teacher.name} teaches live classes at your school. Yours are listed here.`);
      router.push('/learn/live');
    }
  };
  const side = wide ? styles.quietWide : !phone && styles.even;
  return (
    <View style={[styles.bar, wide && styles.barWide]}>
      <View style={styles.lead}>
        <Icon name="target" size={30} color={Maple.blue} />
        <Text style={styles.title} accessibilityRole="header">
          Next steps
        </Text>
        {work.next_steps && wide ? <View style={styles.rule} /> : null}
        {work.next_steps && wide ? <Text style={styles.text}>{work.next_steps}</Text> : null}
      </View>
      {work.next_steps && !wide ? <Text style={styles.text}>{work.next_steps}</Text> : null}
      <View style={[styles.actions, !wide && styles.actionsClose, phone && styles.actionsStack]}>
        {practice ? (
          <Pressable style={[styles.main, wide ? styles.mainWide : !phone && styles.even]} onPress={onPractice} accessibilityRole="button" accessibilityLabel={`${practice.result ? 'Review' : 'Start'} remedial practice, ${practice.questions.length} questions on ${practice.topic}`}>
            <Icon name="playLine" size={22} color={Maple.white} />
            <View>
              <Text style={styles.mainText}>{practice.result ? 'Review remedial practice' : 'Start remedial practice'}</Text>
              <Text style={styles.mainSub}>{practice.result ? `${practice.result.correct} of ${practice.result.total} right last time` : `${practice.questions.length} questions on ${practice.topic}`}</Text>
            </View>
          </Pressable>
        ) : null}
        <Quiet label="Open chat" icon="chatBubble" style={side} onPress={() => (thread_id === null ? setWriting(true) : open(thread_id))} />
        <Quiet label="Book live class" icon="calendar" style={side} onPress={book} />
      </View>
      <ChatSheet teacher={teacher.name} visible={writing} onClose={() => setWriting(false)} send={send} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: Space.sm, padding: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  barWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 80, paddingHorizontal: Space.xl },
  lead: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: Space.md },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  rule: { width: 1, height: 40, marginHorizontal: Space.md, backgroundColor: Maple.borderStrong },
  text: { ...TypeScale.bodySecondary, flexShrink: 1, maxWidth: 210, color: Maple.body },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Space.xl },
  actionsClose: { gap: Space.xs },
  actionsStack: { flexDirection: 'column', alignItems: 'stretch' },
  main: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.md, minHeight: 54, paddingHorizontal: Space.xl, borderRadius: Radii.control, backgroundColor: Maple.blue },
  mainWide: { minWidth: 290 },
  even: { flexGrow: 1 },
  mainText: { ...TypeScale.cardTitle, color: Maple.white },
  mainSub: { ...TypeScale.meta, color: Maple.white },
  quiet: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.md, minHeight: 44, paddingHorizontal: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  quietWide: { minWidth: 200 },
  quietText: { ...TypeScale.button, color: Maple.blue },
});
