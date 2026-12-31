import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { UpgradeNote } from '@/features/access/UpgradeNote';
import { useAccess } from '@/lib/access/access-context';

import { BLUE, BODY, GREEN, INK, letter, MATH, RED } from './ExamParts';
import { opensWords } from './live-exam';
import type { ExamState, Question } from './useExam';
import { Maple } from '@/constants/maple';

const TABS = ['Explanation', 'Marking Scheme', 'Related Topic'] as const;
type Tab = (typeof TABS)[number];

function Steps({ q, phone }: { q: Question; phone: boolean }) {
  const open = useAccess().hasFeature('stepByStep');
  if (!open) {
    return (
      <>
        <Text style={styles.heading}>Step-by-step solution</Text>
        <UpgradeNote what="Step-by-step past paper solutions" needs="pro" compact={phone} />
      </>
    );
  }
  if (q.steps.length === 0) return <Text style={styles.closedText}>This question has no worked steps. Its answer is in the marking scheme.</Text>;
  return (
    <>
      <Text style={styles.heading}>Step-by-step solution</Text>
      <View style={[styles.steps, phone && styles.stepsP]}>
        {q.steps.map((st, i) => (
          <View key={st.label + st.math} style={styles.step}>
            <View style={styles.num}>
              <Text style={styles.numText}>{i + 1}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.stepLabel}>{st.label}</Text>
              <Text style={[styles.math, phone && styles.mathP]}>{st.math}</Text>
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

/** What earns each mark of a written question, under the learner's own words. */
function Guide({ q, s }: { q: Question; s: ExamState }) {
  const words = s.sheet.answers[q.n];
  return (
    <>
      <Text style={styles.heading}>Marking scheme</Text>
      <View style={styles.table}>
        <View style={[styles.tr, styles.th]}>
          <Text style={[styles.td, styles.flex, styles.thText]}>What earns the marks</Text>
          <Text style={[styles.td, styles.tdM, styles.thText]}>Marks</Text>
        </View>
        {(q.guide ?? []).map((line) => (
          <View key={line.says} style={styles.tr}>
            <Text style={[styles.td, styles.flex, styles.tdLine]}>{line.says}</Text>
            <Text style={[styles.td, styles.tdM, styles.award]}>{line.marks}</Text>
          </View>
        ))}
      </View>
      <View style={styles.compare}>
        <Text style={styles.compareLabel}>Your answer</Text>
        <Text style={styles.compareValue}>{typeof words === 'string' && words.trim() ? words : 'Not answered'}</Text>
      </View>
    </>
  );
}

/** The marking scheme's line for the question, set against the learner's own answer. */
function Scheme({ q, s }: { q: Question; s: ExamState }) {
  const answer = s.sheet.answers[q.n];
  const chosen = typeof answer === 'number' ? answer : null;
  const verdict = chosen == null ? null : chosen === q.answer;
  return (
    <>
      <Text style={styles.heading}>{s.official ? 'Official UNEB marking scheme' : 'Marking scheme'}</Text>
      <View style={styles.table}>
        <View style={[styles.tr, styles.th]}>
          <Text style={[styles.td, styles.tdQ, styles.thText]}>Qn</Text>
          <Text style={[styles.td, styles.flex, styles.thText]}>Expected answer</Text>
          <Text style={[styles.td, styles.tdM, styles.thText]}>Mark</Text>
        </View>
        <View style={styles.tr}>
          <Text style={[styles.td, styles.tdQ]}>{q.n}</Text>
          <Text style={[styles.td, styles.flex, styles.tdMath]}>{q.scheme.answer}</Text>
          <Text style={[styles.td, styles.tdM, styles.award]}>{`${q.scheme.award} (${q.marks ?? 1})`}</Text>
        </View>
      </View>
      {q.scheme.notes.map((n) => (
        <Text key={n} style={styles.note}>{`•  ${n}`}</Text>
      ))}
      <View style={[styles.compare, verdict === true && styles.compareGood, verdict === false && styles.compareBad]}>
        <Text style={styles.compareLabel}>Your answer</Text>
        <Text style={styles.compareValue}>{chosen == null ? 'Not answered yet' : `${letter(chosen)}. ${q.options[chosen]}`}</Text>
        {verdict == null ? null : (
          <View style={styles.verdict}>
            <Icon name={verdict ? 'check' : 'close'} size={14} color={verdict ? GREEN : RED} />
            <Text style={[styles.verdictText, { color: verdict ? Maple.successText : RED }]}>{verdict ? `Matches the scheme • ${q.scheme.award} awarded, ${q.marks ?? 1} / ${q.marks ?? 1}` : `Does not match the scheme • 0 / ${q.marks ?? 1}`}</Text>
          </View>
        )}
      </View>
    </>
  );
}

function Topic({ q }: { q: Question }) {
  return (
    <>
      <Text style={styles.heading}>Related topic</Text>
      <View style={styles.topic}>
        <View style={styles.topicIcon}>
          <Icon name="book" size={20} color={BLUE} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.topicTitle}>{q.topic.title}</Text>
          <Text style={styles.topicMeta}>{q.topic.meta}</Text>
        </View>
      </View>
      <Pressable style={styles.topicBtn} onPress={() => router.push('/learn/course')} accessibilityRole="link">
        <Text style={styles.topicBtnText}>Revise this topic</Text>
        <Icon name="arrowRight" size={16} color={BLUE} />
      </Pressable>
    </>
  );
}

/** Stands in for the worked steps and the scheme until the learner has checked their answer. */
function Closed({ mock, opensOn }: { mock: boolean; opensOn: string | null }) {
  const when = opensOn ? `${opensOn.includes('T') ? 'at' : 'on'} ${opensWords(opensOn)}` : 'when you submit the paper';
  return (
    <View style={styles.closed}>
      <Icon name="lock" size={18} color={BODY} />
      <Text style={styles.closedText}>{mock ? `The worked solution and the marking scheme open ${when}.` : 'Check your answer to open the worked solution and the marking scheme.'}</Text>
    </View>
  );
}

/** Explanation, marking scheme and related topic for the open question; the first two once it is checked. */
export function SolutionTabs({ s, phone = false }: { s: ExamState; phone?: boolean }) {
  const [tab, setTab] = useState<Tab>('Explanation');
  const body = tab === 'Related Topic' ? <Topic q={s.q} /> : !s.revealed ? <Closed mock={s.mock} opensOn={s.opensOn} /> : tab === 'Explanation' ? <Steps q={s.q} phone={phone} /> : s.q.kind === 'written' ? <Guide q={s.q} s={s} /> : <Scheme q={s.q} s={s} />;
  return (
    <>
      <View style={[styles.tabs, phone && styles.tabsP]} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t === tab;
          return (
            <Pressable key={t} style={styles.tab} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[styles.tabText, phone && styles.tabTextP, on && styles.tabOn]}>{t}</Text>
              {on ? <View style={styles.tabLine} /> : null}
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.body, phone && styles.bodyP]}>
        {body}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabs: { flexDirection: 'row', gap: 38, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tabsP: { gap: 22, paddingHorizontal: 0 },
  tab: { paddingVertical: 10, paddingHorizontal: 2 },
  tabText: { fontSize: 13.5, color: Maple.body },
  tabTextP: { fontSize: 12.5 },
  tabOn: { color: BLUE, fontWeight: '600' },
  tabLine: { position: 'absolute', left: -12, right: -12, bottom: -1, height: 3, backgroundColor: BLUE },
  body: { paddingHorizontal: 21, paddingTop: 20 },
  bodyP: { paddingHorizontal: 0, paddingTop: 14 },
  heading: { fontSize: 14.5, fontWeight: '700', color: INK },
  closed: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 8, backgroundColor: Maple.blueSoft },
  closedText: { flex: 1, fontSize: 13, color: BODY },
  steps: { gap: 18, marginTop: 18 },
  stepsP: { gap: 14, marginTop: 12 },
  step: { flexDirection: 'row', gap: 18 },
  num: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: Maple.blueSelected },
  numText: { fontSize: 14, fontWeight: '700', color: BLUE },
  stepLabel: { fontSize: 13.5, color: Maple.navy },
  math: { marginTop: 4, fontFamily: MATH, fontStyle: 'italic', fontSize: 17, color: Maple.navy },
  mathP: { fontSize: 15 },
  table: { marginTop: 12, borderRadius: 6, borderWidth: 1, borderColor: Maple.border, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 34 },
  th: { backgroundColor: Maple.blueSoft, borderBottomWidth: 1, borderBottomColor: Maple.border },
  td: { paddingHorizontal: 10, fontSize: 13, color: INK },
  thText: { fontSize: 11.5, fontWeight: '600', color: BODY },
  tdQ: { width: 44 },
  tdM: { width: 76, textAlign: 'right' },
  tdMath: { fontFamily: MATH, fontStyle: 'italic', fontSize: 15 },
  tdLine: { paddingVertical: 8, lineHeight: 19 },
  award: { fontWeight: '700', color: BLUE },
  note: { marginTop: 8, fontSize: 12.5, color: BODY },
  compare: { marginTop: 14, padding: 12, borderRadius: 8, backgroundColor: Maple.blueSoft },
  compareGood: { backgroundColor: Maple.successSoft },
  compareBad: { backgroundColor: Maple.errorSoft },
  compareLabel: { fontSize: 11.5, color: BODY },
  compareValue: { marginTop: 3, fontSize: 14, fontWeight: '600', color: INK },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  verdictText: { fontSize: 12.5, fontWeight: '600' },
  topic: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: Maple.border },
  topicIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: Maple.blueSoft },
  topicTitle: { fontSize: 14.5, fontWeight: '600', color: INK },
  topicMeta: { marginTop: 3, fontSize: 12, color: BODY },
  topicBtn: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingHorizontal: 14, height: 38, borderRadius: 6, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  topicBtnText: { fontSize: 13, fontWeight: '500', color: BLUE },
});
