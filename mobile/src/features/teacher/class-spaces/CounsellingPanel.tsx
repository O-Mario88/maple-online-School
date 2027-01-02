import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Type } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { FormSheet } from '@/features/shared/FormSheet';
import { todayISO } from '@/lib/school/cocurricular';
import { followUpLine, sessionLine, type CounselSession } from '@/lib/school/counselling';
import { useCounselGuide, useCounselMine } from '@/lib/school/counselling-queries';

import { RecordSessionSheet, SessionSheet } from './CounselSessionSheets';

/**
 * Teach › Class spaces › Guidance & Counselling (docs/curriculum-ncdc.md section 14, N8c). Every member of staff opens
 * the guide here. A counsellor, or a teacher the school names to counsel, also keeps a record of the sessions they
 * hold, which only they can read.
 */
export function CounsellingPanel() {
  const mine = useCounselMine(true);
  const [sheet, setSheet] = useState<'guide' | 'record' | null>(null);
  const [open, setOpen] = useState<CounselSession | null>(null);
  const counsels = (mine.data?.schools.length ?? 0) > 0;
  const sessions = mine.data?.sessions ?? [];
  const today = todayISO();

  return (
    <Panel style={styles.panel}>
      <View style={styles.head}>
        <Icon name="heart" size={16} color={Maple.blue} />
        <View style={styles.flexOne}>
          <Type role="cardTitle">Guidance & Counselling</Type>
          <Type role="meta">
            {counsels
              ? 'A private record of the sessions you hold: only you can read it. Hold sessions in co-curricular time (2:55–4:30 pm in Lower Secondary), so no lesson is missed.'
              : 'How to hold a counselling session well, for every member of staff. Your school names who keeps a counselling record.'}
          </Type>
        </View>
      </View>
      <View style={styles.actions}>
        <Button label="Read the guide" icon="book" compact variant="secondary" onPress={() => setSheet('guide')} />
        {counsels ? <Button label="Record a session" icon="plus" compact onPress={() => setSheet('record')} /> : null}
      </View>
      {mine.error ? <ErrorText message={mine.error.message} /> : null}
      {counsels && sessions.length === 0 ? <Type role="meta">No sessions recorded yet.</Type> : null}
      {sessions.map((s) => {
        const due = followUpLine(s, today);
        return (
          <View key={s.id} style={styles.row}>
            <View style={styles.flexOne}>
              <Type role="label">{sessionLine(s)}</Type>
              <Text style={[styles.due, due.late && styles.late]}>{`${due.text} · ${s.school_name}`}</Text>
            </View>
            <Button label="Open" compact onPress={() => setOpen(s)} />
          </View>
        );
      })}
      <GuideSheet visible={sheet === 'guide'} onClose={() => setSheet(null)} />
      {mine.data && counsels ? <RecordSessionSheet visible={sheet === 'record'} onClose={() => setSheet(null)} mine={mine.data} /> : null}
      <SessionSheet key={open?.id ?? 0} session={open} onClose={() => setOpen(null)} />
    </Panel>
  );
}

/** The staff guide, section by section, each with the pages of NCDC's books it follows. */
function GuideSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const guide = useCounselGuide(visible);
  return (
    <FormSheet visible={visible} title={guide.data?.title ?? 'Guidance and counselling'} onClose={onClose}>
      {guide.error ? <ErrorText message={guide.error.message} /> : null}
      {guide.isPending ? <Type role="meta">Loading the guide…</Type> : null}
      {guide.data ? <Text style={styles.source}>{guide.data.source}</Text> : null}
      {guide.data?.sections.map((s) => (
        <View key={s.key} style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {s.title}
          </Text>
          {s.points.map((p) => (
            <View key={p} style={styles.point}>
              <Text aria-hidden style={styles.bullet}>•</Text>
              <Text style={styles.pointText}>{p}</Text>
            </View>
          ))}
          <Text style={styles.pages}>{s.pages}</Text>
        </View>
      ))}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  panel: { gap: Space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  flexOne: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.md, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.blueLine },
  due: { ...TypeScale.meta, color: Maple.muted },
  late: { color: Maple.errorText, fontWeight: '600' },
  source: { ...TypeScale.meta, color: Maple.muted },
  section: { gap: 6, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.blueLine },
  sectionTitle: { ...TypeScale.cardTitle, color: Maple.navy, fontWeight: '700' },
  point: { flexDirection: 'row', gap: 8 },
  bullet: { ...TypeScale.bodySecondary, color: Maple.blue },
  pointText: { ...TypeScale.bodySecondary, flex: 1, color: Maple.body },
  pages: { ...TypeScale.meta, color: Maple.muted, fontStyle: 'italic' },
});
