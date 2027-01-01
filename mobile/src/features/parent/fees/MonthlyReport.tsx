/**
 * The monthly "Your Investment in Learning" report on the parent's Fees & learning progress page (Edwin, 18 Dec
 * 2026): a slim card under the fee breakdown and payment history, in their style, that opens the month's report:
 * skills newly mastered, marks that rose, teachers' feedback and where help at home counts.
 */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { Btn, Card, IconTile } from '@/features/portal/PortalParts';
import type { LearningReport } from '@/features/portal/portalTypes';
import type { Tone } from '@/features/portal/tokens';
import { BODY, LINE, NAVY, WHITE } from '@/features/portal/tokens';
import { Maple } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

function Section({ icon, tone, title, empty, children }: { icon: IconName; tone: Tone; title: string; empty: string | null; children?: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <IconTile icon={icon} tone={tone} size={40} radius={10} />
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {empty ? <Text style={styles.empty}>{empty}</Text> : children}
    </View>
  );
}

function ReportSheet({ report, child, onClose }: { report: LearningReport; child: string; onClose: () => void }) {
  const r = report;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the report">
        <Pressable style={styles.sheet} onPress={() => undefined}>
          <View style={styles.sheetHead}>
            <View style={styles.sheetHeadText}>
              <Text style={styles.sheetTitle} accessibilityRole="header">
                Your Investment in Learning
              </Text>
              <Text style={styles.sheetSub}>
                {child} · {r.monthName}
              </Text>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
              <Icon name="close" size={24} color={NAVY} />
            </Pressable>
          </View>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            <Section icon="award" tone="green" title="Newly mastered skills" empty={r.mastered.length ? null : `No new skills mastered yet in ${r.month}.`}>
              {r.mastered.map((m) => (
                <Text key={`${m.subject}-${m.topic}`} style={styles.item}>
                  {m.topic}
                  <Text style={styles.itemMeta}> · {m.subject}</Text>
                </Text>
              ))}
            </Section>
            <Section icon="chart" tone="blue" title="Improvements" empty={r.improvements.length ? null : `No marks have risen yet in ${r.month}.`}>
              {r.improvements.map((m) => (
                <View key={m.subject} style={styles.rise}>
                  <Text style={styles.item}>{m.subject}</Text>
                  <Text style={styles.riseFigure}>
                    {m.from}% → {m.to}%
                  </Text>
                </View>
              ))}
            </Section>
            <Section icon="chat" tone="orange" title="Teacher feedback" empty={r.feedback.length ? null : `No written feedback yet in ${r.month}.`}>
              {r.feedback.map((fb) => (
                <View key={`${fb.work}-${fb.date}`} style={styles.quote}>
                  <Text style={styles.quoteText}>“{fb.comment}”</Text>
                  <Text style={styles.itemMeta}>{[fb.teacher, fb.work, fb.date].filter(Boolean).join(' · ')}</Text>
                </View>
              ))}
            </Section>
            <Section icon="heart" tone="purple" title="Where your help counts" empty={r.support.length ? null : 'Nothing needs extra help just now.'}>
              <Text style={styles.lead}>Ask {child} to explain these, and practise them together:</Text>
              {r.support.map((m) => (
                <Text key={`${m.subject}-${m.topic}`} style={styles.item}>
                  {m.topic}
                  <Text style={styles.itemMeta}> · {m.subject}</Text>
                </Text>
              ))}
            </Section>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** The slim card that opens the month's report; nothing while there is no report. */
export function ReportCard({ report, child, phone }: { report: LearningReport | null; child: string; phone?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!report) return null;
  return (
    <Card style={[styles.card, phone && styles.cardPhone]}>
      <IconTile icon="chart" tone="purple" size={phone ? 44 : 52} radius={12} />
      <View style={styles.cardText}>
        <Text style={[styles.cardTitle, phone && styles.cardTitlePhone]}>{report.month} report ready</Text>
        <Text style={styles.cardSub}>Your Investment in Learning: what {child} mastered and improved, and where your help counts.</Text>
      </View>
      <Btn label="Open report" kind="outline" onPress={() => setOpen(true)} height={phone ? 44 : 48} style={styles.open} />
      {open ? <ReportSheet report={report} child={child} onClose={() => setOpen(false)} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 18, paddingHorizontal: 30, paddingVertical: 20, marginBottom: 26 },
  cardPhone: { marginBottom: 0, paddingHorizontal: 18, paddingVertical: 18, gap: 14 },
  cardText: { flex: 1, minWidth: 200, gap: 4 },
  cardTitle: { fontSize: 20, fontWeight: '800', color: NAVY },
  cardTitlePhone: { fontSize: 18 },
  cardSub: { fontSize: 15, color: BODY, lineHeight: 21 },
  open: { paddingHorizontal: 22, borderWidth: 1.5 },
  backdrop: { flex: 1, backgroundColor: Maple.overlay, alignItems: 'center', justifyContent: 'center', padding: 20 },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '90%', borderRadius: 16, backgroundColor: WHITE },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 22, borderBottomWidth: 1, borderBottomColor: LINE },
  sheetHeadText: { flex: 1, gap: 4 },
  sheetTitle: { fontSize: 22, fontWeight: '800', color: NAVY },
  sheetSub: { fontSize: 15, color: BODY },
  sheetBody: { padding: 22, gap: 22 },
  section: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: NAVY },
  empty: { fontSize: 15, color: BODY },
  lead: { fontSize: 15, color: BODY, lineHeight: 21 },
  item: { fontSize: 16, color: NAVY, lineHeight: 22 },
  itemMeta: { fontSize: 14, color: BODY },
  rise: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  riseFigure: { fontSize: 16, fontWeight: '700', color: Maple.success },
  quote: { gap: 4, paddingLeft: 12, borderLeftWidth: 3, borderLeftColor: LINE },
  quoteText: { fontSize: 16, color: NAVY, lineHeight: 22 },
});
