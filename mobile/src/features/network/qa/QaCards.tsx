/**
 * Q&A with Learners' question and class cards (the Dec 2026 mockups): the question banner with its
 * subject, Open, due time, privacy and picture; Class progress with its ring, counts and Remind; and
 * Answer insights, how many answers mention each of the teacher's key concepts.
 */
import { LinearGradient } from 'expo-linear-gradient';
import Head from 'expo-router/head';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap, usePageTitle } from '@/components/ui';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { dueLine } from '@/lib/network/learner-home';
import { percentAnswered, type QuestionReview, type ReviewProgress } from '@/lib/network/review';

import { Overlay } from '@/constants/palette';
import { Qa } from './qa-style';

export function Ring({ percent, size, stroke, label }: { percent: number; size: number; stroke: number; label: number }) {
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={`${percent}% answered`}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={Qa.track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={Qa.blue}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(length * percent) / 100} ${length}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={StyleSheet.absoluteFill}>
        <View style={s.ringMid}>
          <Text style={[s.ringText, { fontSize: label }]}>{percent}%</Text>
        </View>
      </View>
    </View>
  );
}

interface BannerProps {
  q: QuestionReview;
  phone: boolean;
  onEdit: () => void;
  onMenu: () => void;
}

/** The question as the learners saw it, with its picture fading in from the right. */
export function Banner({ q, phone, onEdit, onMenu }: BannerProps) {
  const titleType = usePageTitle();
  const due = q.open ? (dueLine(q.due) ?? 'Open until you close it') : 'Closed';
  return (
    <View style={[s.banner, phone && s.bannerPhone]}>
      {q.picture ? (
        <View style={[s.art, phone && s.artPhone]} pointerEvents="none">
          <Image decorative source={q.picture} style={s.fill} contentFit="cover" />
          <LinearGradient colors={[Qa.banner, Overlay.tintF4F7FDA0]} start={{ x: 0, y: 0.5 }} end={{ x: phone ? 0.45 : 0.3, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </View>
      ) : null}
      <View style={[s.chips, phone && s.chipsPhone]}>
        <View style={[s.chip, s.chipBlue, phone && s.chipPhone]}>
          <Text style={[s.chipText, s.chipBlueText, phone && s.chipTextPhone]}>{q.chip}</Text>
        </View>
        {phone ? null : <View style={s.chipRule} />}
        <View style={[s.chip, q.open ? s.chipGreen : s.chipGrey, phone && s.chipPhone]}>
          <View style={[s.dot, !q.open && s.dotGrey]} />
          <Text style={[s.chipText, q.open ? s.chipGreenText : s.chipGreyText, phone && s.chipTextPhone]}>{q.open ? 'Open' : 'Closed'}</Text>
        </View>
        <View style={s.flex} />
        {phone ? null : (
          <Tap onPress={onEdit} label="Edit the question" style={s.edit}>
            <Icon name="edit" size={16} color={Qa.ink} />
            <Text style={s.editText}>Edit</Text>
          </Tap>
        )}
        <Tap onPress={onMenu} label="More for this question" style={s.more}>
          <Icon name="more" size={20} color={Qa.ink} />
        </Tap>
      </View>
      <Head>
        <title>{`${q.title} · Maple`}</title>
      </Head>
      <Text style={[s.title, titleType, phone && s.titlePhone]} {...PAGE_TITLE}>
        {q.title}
      </Text>
      {q.prompt ? <Text style={[s.prompt, phone && s.promptPhone]}>{phone ? q.prompt.replace(/^Write a short explanation/, 'Explain') : q.prompt}</Text> : null}
      <View style={[s.meta, phone && s.metaPhone]}>
        <Icon name="clock" size={phone ? 16 : 17} color={Qa.body} />
        <Text style={[s.metaText, phone && s.metaTextPhone]}>{due}</Text>
        {q.private ? (
          <>
            <View style={[s.metaRule, phone && s.metaRulePhone]} />
            <Icon name="lock" size={phone ? 16 : 17} color={Qa.body} />
            <Text style={[s.metaText, phone && s.metaTextPhone]}>{phone ? 'Private' : 'Private feedback'}</Text>
          </>
        ) : null}
      </View>
    </View>
  );
}

function ProgressRow({ dot, label, value, last }: { dot: string; label: string; value: number; last?: boolean }) {
  return (
    <View style={[s.row, !last && s.rowRule]}>
      <View style={[s.rowDot, { backgroundColor: dot }]} />
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{value}</Text>
    </View>
  );
}

/** Wide screens: the class's progress with its ring, the three counts and Remind. */
export function ProgressCard({ p, onRemind }: { p: ReviewProgress; onRemind: () => void }) {
  const pct = percentAnswered(p);
  return (
    <View style={[s.side, s.progress]}>
      <Text style={s.sideTitle}>Class progress</Text>
      <View style={s.ringRow}>
        {pct != null ? <Ring percent={pct} size={100} stroke={9} label={22} /> : null}
        <View style={s.ringRule} />
        <View style={s.flex}>
          <Text style={s.big}>{p.audience != null ? `${p.answered} of ${p.audience}` : `${p.answered}`}</Text>
          <Text style={s.bigSub}>learners answered</Text>
        </View>
      </View>
      <View style={s.rows}>
        <ProgressRow dot={Qa.greenDot} label="Feedback sent" value={p.reviewed} />
        <ProgressRow dot={Qa.amber} label="Needs feedback" value={p.needsFeedback} />
        {p.notAnswered != null ? <ProgressRow dot={Qa.grey} label="No answer yet" value={p.notAnswered} last /> : null}
      </View>
      {p.notAnswered ? (
        <Tap onPress={onRemind} label={`Remind ${p.notAnswered} learners`} style={s.remind} hoverStyle={s.remindHover}>
          <Icon name="bell" size={17} color={Qa.blueText} />
          <Text style={s.remindText}>{p.notAnswered === 1 ? 'Remind 1 learner' : `Remind ${p.notAnswered} learners`}</Text>
        </Tap>
      ) : null}
    </View>
  );
}

/** Phones: the ring, the count and Insights in one card. */
export function ProgressStrip({ p, onInsights }: { p: ReviewProgress; onInsights: () => void }) {
  const pct = percentAnswered(p);
  return (
    <View style={s.strip}>
      {pct != null ? <Ring percent={pct} size={60} stroke={6} label={15} /> : null}
      <View style={s.stripText}>
        <Text style={s.stripBig}>{p.audience != null ? `${p.answered} of ${p.audience} answered` : `${p.answered} answered`}</Text>
        <Text style={s.stripSub}>{`${p.reviewed} reviewed • ${p.needsFeedback} pending`}</Text>
      </View>
      <View style={s.stripRule} />
      <Tap onPress={onInsights} label="Answer insights" style={s.stripLink}>
        <Icon name="barsUp" size={20} color={Qa.blue} strokeWidth={2.4} />
        <Text style={s.stripLinkText}>Insights</Text>
        <Icon name="chevronRight" size={16} color={Qa.ink} />
      </Tap>
    </View>
  );
}

/** How many answers mention each key concept, with the answers behind each count on request. */
export function InsightsCard({ q, open, onBreakdown, framed = true }: { q: QuestionReview; open: boolean; onBreakdown: () => void; framed?: boolean }) {
  const total = Math.max(1, q.progress.answered);
  const names = new Map(q.answers.map((a) => [a.id, a.name]));
  return (
    <View style={framed ? [s.side, s.insights] : null}>
      {framed ? (
        <View style={s.insightsHead}>
          <Icon name="sparkle" size={20} color={Qa.blue} />
          <Text style={s.sideTitle}>Answer insights</Text>
        </View>
      ) : null}
      <Text style={s.insightsSub}>{q.keyConcepts.length ? 'Key concepts mentioned' : 'Add key concepts to the question to count them in the answers.'}</Text>
      {q.insights.map((c) => (
        <View key={c.concept} style={s.concept}>
          <Text style={s.conceptName}>{c.concept}</Text>
          <View style={s.barRow}>
            <View style={s.track}>
              <View style={[s.bar, { width: `${Math.min(100, (c.count / total) * 100)}%` }]} />
            </View>
            <Text style={s.conceptCount}>{c.count}</Text>
          </View>
          {open ? (
            <Text style={s.breakdown}>
              {c.answerIds
                .map((id) => names.get(id))
                .filter(Boolean)
                .join(', ') || 'None of the answers shown here'}
            </Text>
          ) : null}
        </View>
      ))}
      {q.insights.length ? (
        <Tap onPress={onBreakdown} label={open ? 'Hide breakdown' : 'View breakdown'} style={s.viewLink}>
          <Text style={s.viewText}>{open ? 'Hide breakdown' : 'View breakdown'}</Text>
          <Icon name={open ? 'arrowUp' : 'arrowRight'} size={16} color={Qa.blueText} strokeWidth={2.2} />
        </Tap>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  fill: { width: '100%', height: '100%' },
  ringMid: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ringText: { color: Qa.ink, fontWeight: '800' },
  banner: { minHeight: 168, paddingTop: 16, paddingLeft: 18, paddingBottom: 18, paddingRight: 360, borderRadius: 12, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.banner, overflow: 'hidden' },
  bannerPhone: { minHeight: 152, paddingTop: 11, paddingLeft: 13, paddingRight: 12, paddingBottom: 11, borderRadius: 13 },
  art: { position: 'absolute', top: 0, right: 0, bottom: 0, width: 334 },
  artPhone: { width: 170 },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 24 },
  chipsPhone: { gap: 10, height: 22 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 24, paddingHorizontal: 12, borderRadius: 12 },
  chipPhone: { height: 21, paddingHorizontal: 8, gap: 5 },
  chipBlue: { backgroundColor: Qa.blueSoft },
  chipGreen: { backgroundColor: Qa.greenSoft },
  chipGrey: { backgroundColor: Qa.chip },
  chipText: { fontSize: 13, fontWeight: '700' },
  chipTextPhone: { fontSize: 12.5 },
  chipBlueText: { color: Qa.blueText },
  chipGreenText: { color: Qa.green },
  chipGreyText: { color: Qa.muted },
  chipRule: { width: 1, height: 20, backgroundColor: Qa.line },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Qa.greenDot },
  dotGrey: { backgroundColor: Qa.grey },
  edit: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 28, paddingHorizontal: 8, borderRadius: 6 },
  editText: { color: Qa.ink, fontSize: 13.5, fontWeight: '500' },
  more: { width: 32, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  title: { marginTop: 15, color: Qa.ink, fontSize: 27.5, lineHeight: 32, fontWeight: '800', letterSpacing: -0.3 },
  // On a phone the question sits beside its picture (128 wide), so it keeps the size that fits the column.
  titlePhone: { marginTop: 13, marginRight: 128, fontSize: 21, lineHeight: 24, letterSpacing: -0.3 },
  prompt: { marginTop: 6, color: Qa.body, fontSize: 17, lineHeight: 22 },
  promptPhone: { marginTop: 3, marginRight: 128, fontSize: 13, lineHeight: 18 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 13, height: 22 },
  metaPhone: { gap: 7, marginTop: 11 },
  metaText: { color: Qa.body, fontSize: 13.5 },
  metaTextPhone: { fontSize: 12.5 },
  metaRule: { width: 1, height: 22, backgroundColor: Qa.line, marginHorizontal: 15 },
  metaRulePhone: { height: 15, marginHorizontal: 8 },
  side: { borderRadius: 16, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.card },
  progress: { paddingTop: 11, paddingHorizontal: 12, paddingBottom: 13 },
  sideTitle: { color: Qa.ink, fontSize: 18.5, lineHeight: 24, fontWeight: '800', letterSpacing: -0.2, paddingLeft: 8 },
  ringRow: { flexDirection: 'row', alignItems: 'center', marginTop: 9, paddingLeft: 21 },
  ringRule: { width: 1, height: 74, backgroundColor: Qa.line, marginLeft: 18, marginRight: 22 },
  big: { color: Qa.ink, fontSize: 29, lineHeight: 34, fontWeight: '800', letterSpacing: -0.3 },
  bigSub: { color: Qa.body, fontSize: 14.5, lineHeight: 20 },
  rows: { marginTop: 6, paddingHorizontal: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 27.5 },
  rowRule: { borderBottomWidth: 1, borderBottomColor: Qa.lineSoft },
  rowDot: { width: 9, height: 9, borderRadius: 5 },
  rowLabel: { flex: 1, color: Qa.body, fontSize: 13 },
  rowValue: { color: Qa.ink, fontSize: 15, fontWeight: '700' },
  remind: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, height: 33, marginTop: 9, borderRadius: 7, borderWidth: 1.5, borderColor: Qa.blue, backgroundColor: Qa.white },
  remindHover: { backgroundColor: Qa.blueSoft },
  remindText: { color: Qa.blueText, fontSize: 13.5, fontWeight: '700' },
  insights: { marginTop: 14, paddingTop: 13, paddingHorizontal: 12, paddingBottom: 14 },
  insightsHead: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 7 },
  insightsSub: { marginTop: 2, paddingLeft: 8, color: Qa.body, fontSize: 13.5, lineHeight: 18 },
  concept: { marginTop: 6, paddingHorizontal: 8 },
  conceptName: { color: Qa.ink, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 16, height: 17 },
  track: { flex: 1, height: 7, borderRadius: 4, backgroundColor: Qa.track, overflow: 'hidden' },
  bar: { height: 7, borderRadius: 4, backgroundColor: Qa.blue },
  conceptCount: { width: 22, textAlign: 'right', color: Qa.ink, fontSize: 14, fontWeight: '600' },
  breakdown: { marginTop: 4, color: Qa.muted, fontSize: 13, lineHeight: 18 },
  viewLink: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, paddingLeft: 8, height: 24 },
  viewText: { color: Qa.blueText, fontSize: 13.5, fontWeight: '700' },
  strip: { flexDirection: 'row', alignItems: 'center', marginTop: 10, paddingVertical: 7, paddingLeft: 13, paddingRight: 10, borderRadius: 13, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.card },
  stripText: { flex: 1, marginLeft: 12, gap: 1 },
  stripBig: { color: Qa.ink, fontSize: 16, lineHeight: 21, fontWeight: '800', letterSpacing: -0.2 },
  stripSub: { color: Qa.body, fontSize: 12.5, lineHeight: 17 },
  stripRule: { width: 1, height: 44, backgroundColor: Qa.line, marginLeft: 4, marginRight: 8 },
  stripLink: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 40 },
  stripLinkText: { color: Qa.ink, fontSize: 15, fontWeight: '700' },
});
