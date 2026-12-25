/** One piece of the child's work, opened from the parent's Academics page: what was set, or the mark and feedback. */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Image } from '@/components/picture';
import { Sheet } from '@/components/ui/Sheet';
import { Btn, Pill } from '@/features/portal/PortalParts';
import type { GradeRow, Homework } from '@/features/portal/portalTypes';
import { BODY, LINE, NAVY } from '@/features/portal/tokens';

import { VoicePlayer } from './VoicePlayer';

export type OpenedWork = { kind: 'homework'; item: Homework } | { kind: 'grade'; item: GradeRow };

function Line({ label, value }: { label: string; value: string | undefined }) {
  if (!value) return null;
  return (
    <View style={styles.line}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function Words({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.words}>
      <Text style={styles.label}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

function HomeworkDetails({ h }: { h: Homework }) {
  return (
    <>
      <View style={styles.chips}>
        <Pill label={h.status} tone={h.status === 'Due Today' ? 'red' : 'blue'} />
      </View>
      <Line label="Subject" value={h.subject} />
      <Line label="Topic" value={h.topic === h.subject ? undefined : h.topic} />
      <Line label="Due" value={h.due} />
      <Line label="Set by" value={h.teacher} />
      {h.instructions ? <Words title="What to do" text={h.instructions} /> : null}
    </>
  );
}

function GradeDetails({ g }: { g: GradeRow }) {
  return (
    <>
      <View style={styles.chips}>
        <Pill label={`${g.score}%`} tone="green" />
        <Pill label={`Grade ${g.grade}`} tone="blue" />
      </View>
      <Line label="Subject" value={g.subject} />
      <Line label="Topic" value={g.topic === g.subject ? undefined : g.topic} />
      <Line label="Marked" value={g.date} />
      <Line label="Marked by" value={g.teacher} />
      <Words title="What the teacher said" text={g.comment || 'The teacher sent the mark without a comment.'} />
      {g.voice ? <VoicePlayer voice={g.voice} label="the teacher's feedback" /> : null}
      {g.paper ? <Image source={g.paper} style={styles.paper} contentFit="contain" accessibilityLabel="Marked script with the teacher's notes" /> : null}
    </>
  );
}

export function WorkSheet({ opened, onClose }: { opened: OpenedWork | null; onClose: () => void }) {
  const write = () => {
    onClose();
    router.push('/messages');
  };
  return (
    <Sheet visible={opened !== null} title={opened?.kind === 'grade' ? opened.item.assessment : (opened?.item.title ?? '')} onClose={onClose}>
      {opened?.kind === 'homework' ? <HomeworkDetails h={opened.item} /> : null}
      {opened?.kind === 'grade' ? <GradeDetails g={opened.item} /> : null}
      <Btn label="Message a teacher" icon="chat" kind="outline" onPress={write} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  label: { fontSize: 14, fontWeight: '600', color: NAVY },
  value: { flexShrink: 1, fontSize: 14, color: BODY, textAlign: 'right' },
  words: { gap: 4 },
  text: { fontSize: 14.5, lineHeight: 21, color: BODY },
  paper: { width: '100%', height: 420, borderRadius: 10, borderWidth: 1, borderColor: LINE },
});
