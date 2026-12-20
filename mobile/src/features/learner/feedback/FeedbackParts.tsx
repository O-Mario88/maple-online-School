import { Image } from '@/components/picture';
import { useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ProgressRing } from '@/features/learner/exam/ExamNav';
import { usePlayback } from '@/features/learner/exam/Walkthrough';
import { MathLine } from '@/features/learner/work/MathText';
import { mmss, waveform } from '@/lib/feedback';
import type { IconName } from '@/lib/icons';
import type { MockData } from '@/mock';

export type Feedback = MockData['learner']['assignmentFeedback'];

const NAVY = '#2A4A73';
const INK = '#13233A';
const BODY = '#445870';
const MUTED = '#667B94';
const BORDER = '#DCE5F0';
const GREEN = '#237A48';
const GREEN_SOFT = '#DEF3E5';
const GREEN_TEXT = '#1B6B3B';
const AMBER_SOFT = '#FDECC8';
const AMBER_TEXT = '#9A5410';

const BARS = waveform(42);

export function feedbackSummary(f: Feedback) {
  const maxEach = f.raceMaxPerCriterion || 5;
  const max = f.scoreMax || maxEach * 4;
  const sum = (f.race?.relevance ?? 0) + (f.race?.accuracy ?? 0) + (f.race?.coherence ?? 0) + (f.race?.excellence ?? 0);
  const score = f.scoreObtained || sum;
  const percent = max > 0 ? Math.round((score / max) * 100) : 0;
  return { score, max, percent, maxEach };
}

export function GradedChip({ small = false }: { small?: boolean }) {
  return (
    <View style={[styles.graded, small && styles.gradedS]}>
      <View style={styles.gradedCircle}>
        <Icon name="check" size={10} color="#FFFFFF" />
      </View>
      <Text style={[styles.gradedText, small && styles.gradedTextS]}>Graded</Text>
    </View>
  );
}

/** Full-width top score, CBC level, and verdict banner card (matches Image 3 pixel for pixel). */
export function ScoreBanner({ f, compact = false }: { f: Feedback; compact?: boolean }) {
  const t = feedbackSummary(f);
  const [infoOpen, setInfoOpen] = useState(false);

  return (
    <View style={[styles.banner, compact && styles.bannerCompact]}>
      <View style={styles.bannerLeft}>
        <ProgressRing
          value={t.percent / 100}
          size={64}
          stroke={6}
          color={GREEN}
          track="#E0EFE5"
          labelSize={15}
        />
        <View>
          <Text style={styles.scoreBig}>{`${t.score}/${t.max}`}</Text>
          <Text style={styles.scoreSub}>Score</Text>
        </View>
        <Pressable
          style={styles.cbcPill}
          onPress={() => setInfoOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel="CBC Achievement Identifier info">
          <Icon name="award" size={15} color={GREEN_TEXT} />
          <Text style={styles.cbcPillText}>{f.cbcLevel || 'CBC: Exceeding Expectations'}</Text>
          <Icon name="info" size={14} color={GREEN_TEXT} />
        </Pressable>
      </View>

      {!compact ? <View style={styles.bannerDiv} /> : null}

      <View style={styles.bannerRight}>
        <View style={styles.verdictCircle}>
          <Icon name="check" size={15} color="#FFFFFF" />
        </View>
        <View style={styles.flex}>
          <Text style={styles.verdictTitle}>{f.verdict}</Text>
          <Text style={styles.verdictText}>{f.verdictText}</Text>
        </View>
      </View>

      {infoOpen ? (
        <View style={styles.cbcPopover}>
          <Text style={styles.cbcPopText}>
            Uganda CBC Achievement Identifier 3 (Exceeding Expectations): the learner consistently applies concepts accurately to real-life situations.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function ScoreCard({ f }: { f: Feedback }) {
  return <ScoreBanner f={f} compact />;
}

const RACE_ROWS: readonly {
  key: 'relevance' | 'accuracy' | 'coherence' | 'excellence';
  label: string;
  icon: IconName;
}[] = [
  { key: 'relevance', label: 'Relevance', icon: 'target' },
  { key: 'accuracy', label: 'Accuracy', icon: 'calculator' },
  { key: 'coherence', label: 'Coherence', icon: 'layers' },
  { key: 'excellence', label: 'Excellence', icon: 'star' },
];

const SKILL_ICON_MAP: Record<string, IconName> = {
  flask: 'flask',
  grid: 'calculator',
  ruler: 'triangle',
  settings: 'settings',
  computation: 'calculator',
  critical: 'target',
  communication: 'chatBubble',
};

/** RACE assessment breakdown table + Key skills demonstrated chips (matches Image 3). */
export function RaceBreakdown({ f, phone = false }: { f: Feedback; phone?: boolean }) {
  const maxEach = f.raceMaxPerCriterion || 5;
  const [showInfo, setShowInfo] = useState(false);

  return (
    <View style={styles.raceWrap}>
      <View style={styles.raceHeader}>
        <View style={styles.raceHeadLeft}>
          <Text style={styles.cardHeading}>RACE assessment breakdown</Text>
          <Pressable
            onPress={() => setShowInfo((v) => !v)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="About RACE assessment">
            <Icon name="info" size={15} color={MUTED} />
          </Pressable>
        </View>
        {!phone ? (
          <View style={styles.raceBadgePill}>
            <View style={styles.raceTagBox}>
              <Text style={styles.raceTagText}>RACE</Text>
            </View>
            <Text style={styles.racePillLabels}>Relevance · Accuracy · Coherence · Excellence</Text>
          </View>
        ) : null}
      </View>

      {showInfo ? (
        <Text style={styles.raceExplain}>
          Scored out of {maxEach} per criterion across Relevance, Accuracy, Coherence and Excellence ({maxEach * 4} total).
        </Text>
      ) : null}

      {/* Table Header */}
      {!phone ? (
        <View style={styles.tableHead}>
          <Text style={[styles.th, styles.colCrit]}>Criterion</Text>
          <Text style={[styles.th, styles.colScore]}>Score</Text>
          <Text style={[styles.th, styles.colProg]}>Progress</Text>
          <Text style={[styles.th, styles.colNote]}>Teacher’s note</Text>
        </View>
      ) : null}

      {/* Table Rows */}
      <View style={styles.tableBody}>
        {RACE_ROWS.map((row, idx) => {
          const score = f.race[row.key] ?? 0;
          const pct = maxEach > 0 ? Math.round((score / maxEach) * 100) : 0;
          const strong = pct >= 80;
          const note = f.raceNotes[row.key] ?? '';
          if (phone) {
            return (
              <View key={row.key} style={[styles.rowPhone, idx > 0 && styles.rowBorder]}>
                <View style={styles.rowPhoneTop}>
                  <View style={styles.critCell}>
                    <Icon name={row.icon} size={15} color={NAVY} />
                    <Text style={styles.critText}>{row.label}</Text>
                  </View>
                  <View style={[styles.scorePill, !strong && styles.scorePillWarn]}>
                    <Text style={[styles.scorePillText, !strong && styles.scorePillTextWarn]}>{`${score}/${maxEach}`}</Text>
                  </View>
                </View>
                <View style={styles.progCell}>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${pct}%` }]} />
                  </View>
                  <Text style={styles.pctText}>{`${pct}%`}</Text>
                </View>
                <Text style={styles.noteText}>{note}</Text>
              </View>
            );
          }

          return (
            <View key={row.key} style={[styles.tableRow, idx > 0 && styles.rowBorder]}>
              <View style={[styles.critCell, styles.colCrit]}>
                <Icon name={row.icon} size={15} color={NAVY} />
                <Text style={styles.critText}>{row.label}</Text>
              </View>
              <View style={styles.colScore}>
                <View style={[styles.scorePill, !strong && styles.scorePillWarn]}>
                  <Text style={[styles.scorePillText, !strong && styles.scorePillTextWarn]}>{`${score}/${maxEach}`}</Text>
                </View>
              </View>
              <View style={[styles.progCell, styles.colProg]}>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${pct}%` }]} />
                </View>
                <Text style={styles.pctText}>{`${pct}%`}</Text>
              </View>
              <Text style={[styles.noteText, styles.colNote]}>{note}</Text>
            </View>
          );
        })}
      </View>

      {/* Key skills demonstrated */}
      <View style={styles.skillsFooter}>
        <Text style={styles.skillsLabel}>Key skills demonstrated</Text>
        <View style={styles.skillsWrap}>
          {(f.skillsSeen ?? []).map((sk, i) => {
            const raw = sk as { key: string; label?: string; icon?: string };
            const label = raw.label || raw.key;
            const iconName = SKILL_ICON_MAP[raw.icon ?? raw.key] ?? 'flask';
            return (
              <View key={`${raw.key}-${i}`} style={styles.skillChip}>
                <Icon name={iconName} size={13} color={NAVY} />
                <Text style={styles.skillChipText}>{label}</Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** Interactive voice note bar: navy play disc, clickable waveform bars, duration (0:42), and speed pill (1×). */
export function VoiceNote({ seconds }: { seconds: number }) {
  const total = Math.max(1, seconds || 42);
  const p = usePlayback(total);
  const [w, setW] = useState(1);
  const played = p.pos / total;

  const formatShort = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <View style={styles.voiceBar}>
      <Pressable
        style={styles.voicePlay}
        onPress={p.toggle}
        accessibilityRole="button"
        accessibilityLabel={p.running ? 'Pause teacher voice note' : 'Play teacher voice note'}>
        <Icon name={p.running ? 'pause' : 'playFill'} size={14} color="#FFFFFF" />
      </Pressable>
      <Pressable
        style={styles.wave}
        onLayout={(e: LayoutChangeEvent) => setW(Math.max(1, e.nativeEvent.layout.width))}
        onPress={(e: GestureResponderEvent) => p.seek(e.nativeEvent.locationX / w)}
        accessibilityRole="adjustable"
        accessibilityLabel="Voice note position"
        accessibilityValue={{ min: 0, max: total, now: p.pos, text: mmss(p.pos) }}>
        {BARS.map((b, i) => (
          <View
            key={i}
            style={[
              styles.waveBar,
              {
                height: 5 + b * 17,
                backgroundColor: i / BARS.length <= played && (p.running || p.pos > 0) ? NAVY : '#5E7899',
              },
            ]}
          />
        ))}
      </Pressable>
      <Text style={styles.voiceTime}>{formatShort(p.running || p.pos > 0 ? p.pos : total)}</Text>
      <Pressable
        style={styles.speedPill}
        onPress={p.nextSpeed}
        accessibilityRole="button"
        accessibilityLabel={`${p.speed}x playback speed`}>
        <Text style={styles.speedText}>{`${p.speed}×`}</Text>
      </Pressable>
    </View>
  );
}

/** Teacher profile + voice note + written comment card (matches Image 3 pixel for pixel). */
export function TeacherCard({ f, phone = false }: { f: Feedback; phone?: boolean }) {
  const t = f.teacher;
  return (
    <View style={[styles.teacherCard, phone && styles.teacherCardPhone]}>
      <Image
        source={t.photo}
        style={phone ? styles.teacherPhotoPhone : styles.teacherPhoto}
        contentFit="cover"
        accessibilityLabel={`${t.name} portrait`}
      />
      <View style={styles.teacherBody}>
        <View style={styles.teacherNameRow}>
          <Text style={styles.teacherName}>{t.name}</Text>
          {t.verified !== false ? (
            <View style={styles.verifiedBadge}>
              <Icon name="check" size={9} color="#FFFFFF" />
            </View>
          ) : null}
        </View>
        <Text style={styles.teacherRole}>{t.role}</Text>
        {t.country ? <Text style={styles.teacherCountry}>{`🇺🇬 ${t.country}`}</Text> : null}

        <View style={styles.voiceWrap}>
          <VoiceNote seconds={t.voiceSeconds} />
        </View>

        <Text style={styles.commentHead}>Teacher’s comment</Text>
        <Text style={styles.commentBody}>{t.comment}</Text>
      </View>
    </View>
  );
}

/** Interactive 5-question remedial practice modal targeting the weakest concept. */
export function PracticeSheet({ f, open, onClose }: { f: Feedback; open: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const questions = f.practice?.length ? f.practice : [];
  const [i, setI] = useState(0);
  const [picks, setPicks] = useState<readonly (number | null)[]>(() => questions.map(() => null));

  if (questions.length === 0) return null;
  const done = i >= questions.length;
  const correct = questions.filter((q, k) => picks[k] === q.answer).length;
  const restart = () => {
    setI(0);
    setPicks(questions.map(() => null));
  };
  const q = questions[Math.min(i, questions.length - 1)];
  const pick = picks[i];

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.scrim, { paddingBottom: insets.bottom + 16, paddingTop: insets.top + 16 }]}>
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>Remedial practice: Units & SI</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close practice" hitSlop={10}>
              <Icon name="close" size={18} color={BODY} />
            </Pressable>
          </View>
          {done ? (
            <View style={styles.result}>
              <Text style={styles.resultBig}>{`${correct} / ${questions.length}`}</Text>
              <Text style={styles.resultText}>
                {correct === questions.length ? 'All correct! You have mastered acceleration units.' : 'Good effort. Review the ones you missed and try again.'}
              </Text>
              <View style={styles.sheetBtns}>
                <Pressable style={[styles.btn, styles.half, styles.btnGhost]} onPress={restart} accessibilityRole="button">
                  <Text style={[styles.btnText, { color: NAVY }]}>Try again</Text>
                </Pressable>
                <Pressable style={[styles.btn, styles.half]} onPress={onClose} accessibilityRole="button">
                  <Text style={styles.btnText}>Done</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <Text style={styles.sheetStep}>{`Question ${i + 1} of ${questions.length}`}</Text>
              <MathLine text={q.text} size={15.5} color={INK} />
              <View style={styles.opts}>
                {q.options.map((o, k) => {
                  const right = pick != null && k === q.answer;
                  const wrong = pick === k && k !== q.answer;
                  return (
                    <Pressable
                      key={`${o}-${k}`}
                      style={[styles.opt, right && styles.optRight, wrong && styles.optWrong]}
                      disabled={pick != null}
                      onPress={() => setPicks((prev) => prev.map((v, idx) => (idx === i ? k : v)))}
                      accessibilityRole="button">
                      <Text style={[styles.optText, right && styles.optTextRight, wrong && styles.optTextWrong]}>{o}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {pick != null ? (
                <Pressable style={styles.btn} onPress={() => setI((n) => n + 1)} accessibilityRole="button">
                  <Text style={styles.btnText}>{i === questions.length - 1 ? 'See results' : 'Next question'}</Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  cardHeading: { fontSize: 17, fontWeight: '700', color: INK, letterSpacing: -0.2 },
  graded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: GREEN_SOFT,
  },
  gradedS: { paddingHorizontal: 8, paddingVertical: 3 },
  gradedCircle: { width: 16, height: 16, borderRadius: 8, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  gradedText: { fontSize: 12.5, fontWeight: '700', color: GREEN_TEXT },
  gradedTextS: { fontSize: 11.5 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 18,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    position: 'relative',
  },
  bannerCompact: { flexDirection: 'column', alignItems: 'flex-start', gap: 12 },
  bannerLeft: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 16 },
  scoreBig: { fontSize: 28, fontWeight: '800', color: INK, letterSpacing: -0.6 },
  scoreSub: { fontSize: 12.5, color: MUTED, marginTop: -2 },
  cbcPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 99,
    backgroundColor: '#E7F5EC',
    borderWidth: 1,
    borderColor: '#CBE7D5',
  },
  cbcPillText: { fontSize: 13, fontWeight: '700', color: GREEN_TEXT },
  bannerDiv: { width: 1, height: 48, backgroundColor: '#DCE5F0' },
  bannerRight: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 220 },
  verdictCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verdictTitle: { fontSize: 16.5, fontWeight: '700', color: INK },
  verdictText: { marginTop: 2, fontSize: 13, lineHeight: 18, color: BODY },
  cbcPopover: {
    position: 'absolute',
    left: 20,
    top: '100%',
    marginTop: 6,
    maxWidth: 420,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#13233A',
    zIndex: 40,
  },
  cbcPopText: { fontSize: 12, lineHeight: 17, color: '#FFFFFF' },
  raceWrap: { gap: 12 },
  raceHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  raceHeadLeft: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  raceBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: '#F2F6FB',
    borderWidth: 1,
    borderColor: BORDER,
  },
  raceTagBox: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: '#E1ECF8' },
  raceTagText: { fontSize: 11, fontWeight: '800', color: NAVY },
  racePillLabels: { fontSize: 11.5, color: BODY, fontWeight: '500' },
  raceExplain: { fontSize: 12, color: BODY, backgroundColor: '#F5F9FD', padding: 8, borderRadius: 6 },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    backgroundColor: '#F7FAFD',
    borderRadius: 6,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  th: { fontSize: 12, fontWeight: '700', color: INK },
  tableBody: { gap: 0 },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 6 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#EDF2F8' },
  colCrit: { width: 126 },
  colScore: { width: 64 },
  colProg: { width: 150, paddingRight: 10 },
  colNote: { flex: 1 },
  critCell: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  critText: { fontSize: 13.5, fontWeight: '700', color: INK },
  scorePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
    backgroundColor: GREEN_SOFT,
  },
  scorePillWarn: { backgroundColor: AMBER_SOFT },
  scorePillText: { fontSize: 12.5, fontWeight: '700', color: GREEN_TEXT },
  scorePillTextWarn: { color: AMBER_TEXT },
  progCell: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barTrack: { flex: 1, height: 8, borderRadius: 99, backgroundColor: '#DCE5F0', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 99, backgroundColor: NAVY },
  pctText: { width: 34, fontSize: 12, fontWeight: '600', color: BODY, textAlign: 'right' },
  noteText: { fontSize: 12.5, lineHeight: 17.5, color: BODY },
  rowPhone: { paddingVertical: 10, gap: 6 },
  rowPhoneTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  skillsFooter: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#EDF2F8',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  skillsLabel: { fontSize: 13, fontWeight: '700', color: INK, marginRight: 4 },
  skillsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, flex: 1 },
  skillChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    backgroundColor: '#F6F9FD',
    borderWidth: 1,
    borderColor: '#D6E1EE',
  },
  skillChipText: { fontSize: 12, fontWeight: '600', color: INK },
  teacherCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  teacherCardPhone: { flexDirection: 'column' },
  teacherPhoto: { width: 132, height: 158, borderRadius: 10, backgroundColor: '#E8EEF5' },
  teacherPhotoPhone: { width: 88, height: 88, borderRadius: 10, backgroundColor: '#E8EEF5' },
  teacherBody: { flex: 1, gap: 3 },
  teacherNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  teacherName: { fontSize: 16, fontWeight: '800', color: INK },
  verifiedBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#2B6CB0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  teacherRole: { fontSize: 13, color: BODY },
  teacherCountry: { fontSize: 13, color: INK, fontWeight: '500', marginTop: 1 },
  voiceWrap: { marginTop: 8, marginBottom: 8 },
  voiceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F4F8FC',
    borderWidth: 1,
    borderColor: BORDER,
  },
  voicePlay: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wave: { flex: 1, height: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 2 },
  waveBar: { width: 2.5, borderRadius: 2 },
  voiceTime: { fontSize: 12.5, fontWeight: '600', color: BODY },
  speedPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD7E6',
  },
  speedText: { fontSize: 12, fontWeight: '700', color: INK },
  commentHead: { fontSize: 13.5, fontWeight: '700', color: INK, marginTop: 2 },
  commentBody: { fontSize: 12.5, lineHeight: 18.5, color: BODY },
  scrim: { flex: 1, backgroundColor: 'rgba(13, 25, 42, 0.56)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 },
  sheet: { width: '100%', maxWidth: 480, borderRadius: 14, backgroundColor: '#FFFFFF', padding: 20, gap: 14 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: INK },
  sheetStep: { fontSize: 12, fontWeight: '700', color: NAVY, textTransform: 'uppercase' },
  opts: { gap: 8 },
  opt: { padding: 12, borderRadius: 8, borderWidth: 1, borderColor: BORDER, backgroundColor: '#FAFBFD' },
  optRight: { borderColor: GREEN, backgroundColor: GREEN_SOFT },
  optWrong: { borderColor: '#C53030', backgroundColor: '#FDECEC' },
  optText: { fontSize: 13.5, fontWeight: '600', color: INK },
  optTextRight: { color: GREEN_TEXT },
  optTextWrong: { color: '#9B2C2C' },
  btn: { height: 42, borderRadius: 8, backgroundColor: NAVY, alignItems: 'center', justifyContent: 'center' },
  btnGhost: { backgroundColor: '#EEF3F9' },
  btnText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  result: { alignItems: 'center', gap: 10, paddingVertical: 8 },
  resultBig: { fontSize: 34, fontWeight: '800', color: GREEN },
  resultText: { fontSize: 13.5, color: BODY, textAlign: 'center', lineHeight: 20 },
  sheetBtns: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 6 },
  half: { flex: 1 },
});
