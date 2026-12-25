/** One lesson: when its teacher came, its recording and each learner's attendance. */
import { StyleSheet, Text, View } from 'react-native';

import { Button, ErrorText, Loading } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { Pill } from '@/features/portal/PortalParts';

import type { AttendeeRow, LessonRow } from './lessons';

export interface LessonDetail {
  /** null while it loads. */
  learners: readonly AttendeeRow[] | null;
  failed: boolean;
  retry: () => void;
}

export function LessonSheet({ l, detail, onClose }: { l: LessonRow; detail: LessonDetail; onClose: () => void }) {
  return (
    <Sheet visible title={l.title} onClose={onClose}>
      <View style={s.top}>
        <View style={s.fill}>
          <Text style={s.text}>{`${l.className} · ${l.teacher}`}</Text>
          <Text style={s.small}>{l.when}</Text>
        </View>
        <Pill label={l.state.label} tone={l.state.tone} icon={l.state.icon} />
      </View>
      <View style={s.line}>
        <Text style={s.strong}>Teacher came</Text>
        <Text style={[s.text, l.late && s.bad]}>{l.arrival}</Text>
      </View>
      <View style={s.line}>
        <Text style={s.strong}>Learners came</Text>
        <Text style={s.text}>{l.learners}</Text>
      </View>
      <View style={s.line}>
        <Text style={s.strong}>Recording</Text>
        <Text style={s.text}>{l.recording}</Text>
      </View>
      <Learners detail={detail} counted={l.learners.includes(' of ')} />
    </Sheet>
  );
}

function Learners({ detail, counted }: { detail: LessonDetail; counted: boolean }) {
  if (detail.failed) {
    return (
      <>
        <ErrorText message="Could not load who came." />
        <Button label="Try again" icon="sync" variant="secondary" onPress={detail.retry} />
      </>
    );
  }
  if (!detail.learners) return <Loading label="Loading who came" />;
  if (detail.learners.length === 0) return <Text style={s.small}>This class had no learners when the lesson was scheduled.</Text>;
  // Before anyone is counted, a learner is only expected: nobody is called absent.
  return (
    <View>
      {detail.learners.map((a) => (
        <View key={a.id} style={s.row}>
          <View style={s.fill}>
            <Text style={s.text}>{a.name}</Text>
            {counted ? <Text style={s.small}>{a.line}</Text> : null}
          </View>
          {counted ? (
            <View>
              <Pill label={a.label} tone={a.tone} />
            </View>
          ) : (
            <Text style={s.small}>Not recorded</Text>
          )}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: Space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 52, borderTopWidth: 1, borderTopColor: Maple.border },
  strong: { ...TypeScale.button, color: Maple.navy },
  text: { ...TypeScale.bodySecondary, color: Maple.navy },
  small: { ...TypeScale.meta, color: Maple.body },
  bad: { color: Maple.errorText },
});
