import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ProgressRing } from '@/features/learner/exam/ExamNav';
import { usePlayback } from '@/features/learner/exam/Walkthrough';
import { mmss, waveform } from '@/lib/feedback';
import type { MockData } from '@/mock';

export type Feedback = MockData['learner']['assignmentFeedback'];

const NAVY = '#1E3E66';
const INK = '#111E32';
const BODY = '#4A5E75';
const MUTED = '#6A7E95';
const BORDER = '#E4EBF2';
const SOFT_BG = '#F3F7FC';
const TEAL = '#1F8A68';
const TEAL_SOFT = '#E6F6EF';
const TEAL_TEXT = '#16684C';
const BLUE_SOFT = '#EAF1FA';
const AMBER_SOFT = '#FEF3E1';
const AMBER_TEXT = '#9A5D12';
const RED_SOFT = '#FDECEC';
const RED_TEXT = '#B83232';

const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' });
const BARS = waveform(52);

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
      <Text style={[styles.gradedText, small && styles.gradedTextS]}>Graded</Text>
    </View>
  );
}

/** Screens 11–16 shared top Score Banner (teal 90% ring, 18/20, Excellent work + CBC pill, One skill to revisit). */
export function ScoreBanner({ f, compact = false }: { f: Feedback; compact?: boolean }) {
  const t = feedbackSummary(f);
  const cbcLabel = f.cbcLevel || 'CBC · Exceeding expectations';
  const revisit = f.revisitSkill || 'One skill to revisit · Accuracy';

  if (compact) {
    return (
      <View style={styles.bannerPhone}>
        <View style={styles.bannerPhoneTop}>
          <ProgressRing value={t.percent / 100} size={64} stroke={6} color={TEAL} track="#D7EFE5" labelSize={16} />
          <Text style={styles.scoreBig}>{`${t.score}/${t.max}`}</Text>
        </View>
        <Text style={styles.verdictTitle}>{f.verdict}</Text>
        <View style={styles.cbcPill}>
          <Text style={styles.cbcPillText}>{cbcLabel}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.banner}>
      <ProgressRing value={t.percent / 100} size={64} stroke={6} color={TEAL} track="#D7EFE5" labelSize={16} />
      <Text style={styles.scoreBig}>{`${t.score}/${t.max}`}</Text>
      <View style={styles.bannerMid}>
        <Text style={styles.verdictTitle}>{f.verdict}</Text>
        <View style={styles.cbcPill}>
          <Text style={styles.cbcPillText}>{cbcLabel}</Text>
        </View>
      </View>
      <Text style={styles.revisitText}>{revisit}</Text>
    </View>
  );
}

const RACE_ROWS: readonly { key: 'relevance' | 'accuracy' | 'coherence' | 'excellence'; label: string }[] = [
  { key: 'relevance', label: 'Relevance' },
  { key: 'accuracy', label: 'Accuracy' },
  { key: 'coherence', label: 'Coherence' },
  { key: 'excellence', label: 'Excellence' },
];

/** Screens 11 & 12: Clean stacked RACE assessment breakdown with teal progress bars & skill tags. */
export function RaceBreakdown({ f }: { f: Feedback; phone?: boolean }) {
  const maxEach = f.raceMaxPerCriterion || 5;

  return (
    <View style={styles.raceWrap}>
      <Text style={styles.cardHeading}>RACE assessment breakdown</Text>

      <View style={styles.raceList}>
        {RACE_ROWS.map((row, idx) => {
          const score = f.race?.[row.key] ?? 0;
          const pct = maxEach > 0 ? Math.round((score / maxEach) * 100) : 0;
          const strong = pct >= 80;
          const note = f.raceNotes?.[row.key] ?? '';
          return (
            <View key={row.key} style={[styles.raceRow, idx > 0 && styles.rowBorder]}>
              <View style={styles.raceRowTop}>
                <View style={styles.flex}>
                  <Text style={styles.critTitle}>{row.label}</Text>
                  <Text style={styles.critNote}>{note}</Text>
                </View>
                <View style={[styles.scorePill, !strong && styles.scorePillWarn]}>
                  <Text style={[styles.scorePillText, !strong && styles.scorePillTextWarn]}>{`${score}/${maxEach}`}</Text>
                </View>
              </View>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { width: `${pct}%` }]} />
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.skillsWrap}>
        {(f.skillsSeen ?? []).map((sk, i) => {
          const raw = sk as { key: string; label?: string };
          return (
            <View key={`${raw.key}-${i}`} style={styles.skillTag}>
              <Text style={styles.skillTagText}>{raw.label || raw.key}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Screen 12: Correction formula card ("a = F / m = 36 N / 4 kg = 9 m/s²"). */
export function CorrectionCard({ formula }: { formula: string }) {
  return (
    <View style={styles.correctionCard}>
      <Text style={styles.correctionTitle}>Correction</Text>
      <Text style={styles.correctionFormula}>{formula || 'a = F / m = 36 N / 4 kg = 9 m/s²'}</Text>
    </View>
  );
}

/** Screens 11–14: Teacher feedback card (avatar + Grace Namusoke ✓ + Play / 0:42 / 1× + centered waveform + comment). */
export function TeacherCard({ f }: { f: Feedback; phone?: boolean }) {
  const t = f.teacher;
  const total = Math.max(1, t.voiceSeconds || 42);
  const p = usePlayback(total);
  const [w, setW] = useState(1);
  const played = p.pos / total;

  const formatShort = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <View style={styles.teacherWrap}>
      <Text style={styles.cardHeading}>Teacher feedback</Text>

      <View style={styles.teacherTop}>
        <Image
          source={t.photo}
          style={styles.teacherAvatar}
          contentFit="cover"
          accessibilityLabel={`${t.name} portrait`}
        />
        <View style={styles.flex}>
          <View style={styles.teacherNameRow}>
            <Text style={styles.teacherName}>{t.name}</Text>
            {t.verified !== false ? <Icon name="check" size={13} color={INK} /> : null}
          </View>
          <Text style={styles.teacherRole}>{t.role}</Text>
        </View>
      </View>

      <View style={styles.voiceCtrlRow}>
        <Pressable
          style={styles.playBtn}
          onPress={p.toggle}
          accessibilityRole="button"
          accessibilityLabel={p.running ? 'Pause teacher voice note' : 'Play teacher voice note'}>
          <Icon name={p.running ? 'pause' : 'playFill'} size={12} color="#FFFFFF" />
          <Text style={styles.playBtnText}>{p.running ? 'Pause' : 'Play'}</Text>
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

      <Pressable
        style={styles.waveBox}
        onLayout={(e: LayoutChangeEvent) => setW(Math.max(1, e.nativeEvent.layout.width))}
        onPress={(e: GestureResponderEvent) => p.seek(e.nativeEvent.locationX / w)}
        accessibilityRole="adjustable"
        accessibilityLabel="Teacher voice note waveform"
        accessibilityValue={{ min: 0, max: total, now: p.pos, text: mmss(p.pos) }}>
        {BARS.map((b, i) => (
          <View
            key={i}
            style={[
              styles.waveBar,
              {
                height: 6 + Math.round(b * 36),
                backgroundColor: i / BARS.length <= played && (p.running || p.pos > 0) ? TEAL : NAVY,
              },
            ]}
          />
        ))}
      </Pressable>

      <Text style={styles.commentBody}>{t.comment}</Text>
    </View>
  );
}

/** Screens 11–14: Compact Next steps card (Units of acceleration + Start practice + Open chat + Book live class). */
export function NextStepsCard({ f, onStartPractice }: { f: Feedback; onStartPractice: () => void }) {
  const practiceStep = f.next?.find((n) => n.key === 'practice');
  const title = practiceStep?.title || f.nextStepsSummary || 'Units of acceleration';
  const sub = practiceStep?.sub || `${f.practice?.length || 5} questions · Accuracy`;

  return (
    <View style={styles.nextWrap}>
      <Text style={styles.cardHeading}>Next steps</Text>
      <View style={styles.nextRow}>
        <View style={[styles.tile, { backgroundColor: TEAL_SOFT }]}>
          <Icon name="target" size={16} color={TEAL_TEXT} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.nextItemTitle}>{title}</Text>
          <Text style={styles.nextItemSub}>{sub}</Text>
        </View>
        <Pressable style={styles.startPracBtn} onPress={onStartPractice} accessibilityRole="button">
          <Text style={styles.startPracText}>Start practice</Text>
        </Pressable>
      </View>

      <View style={styles.nextActionsRow}>
        <Pressable style={styles.outlineBtn} onPress={() => router.push('/messages')} accessibilityRole="button">
          <Text style={styles.outlineBtnText}>Open chat</Text>
        </Pressable>
        <Pressable style={styles.outlineBtn} onPress={() => router.push('/learn/live')} accessibilityRole="button">
          <Text style={styles.outlineBtnText}>Book live class</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Screens 15 & 16: Inline Remedial Practice Quiz & Practice Complete Results Card (persisted to Postgres). */
export function RemedialPracticeCard({
  f,
  onComplete,
}: {
  f: Feedback;
  onComplete?: (result: { correct: number; total: number; picks: readonly (number | null)[] }) => void;
}) {
  const questions = f.practice?.length ? f.practice : [];
  const saved = f.practiceResult;
  const [picks, setPicks] = useState<readonly (number | null)[]>(() =>
    saved?.picks?.length === questions.length ? saved.picks : questions.map(() => null),
  );
  const [step, setStep] = useState<number>(() => (saved && saved.total === questions.length ? questions.length : 0));
  const [reviewing, setReviewing] = useState(false);

  if (questions.length === 0) return null;

  const done = step >= questions.length && !reviewing;
  const scoreSummary = feedbackSummary(f);
  const correctTotal = questions.filter((q, idx) => picks[idx] === q.answer).length;
  const pct = Math.round((correctTotal / questions.length) * 100);

  const pickOption = (optIdx: number) => {
    if (picks[step] != null) return;
    setPicks((prev) => prev.map((v, idx) => (idx === step ? optIdx : v)));
  };

  const advance = () => {
    if (reviewing) {
      if (step < questions.length - 1) setStep((n) => n + 1);
      else {
        setReviewing(false);
        setStep(questions.length);
      }
      return;
    }
    const next = step + 1;
    setStep(next);
    if (next >= questions.length && onComplete) {
      const c = questions.filter((q, idx) => picks[idx] === q.answer).length;
      onComplete({ correct: c, total: questions.length, picks });
    }
  };

  const retry = () => {
    setReviewing(false);
    setPicks(questions.map(() => null));
    setStep(0);
  };

  const startReview = () => {
    setReviewing(true);
    setStep(0);
  };

  // Screen 16: Practice Complete Results
  if (done) {
    const groups = new Map<string, { right: number; total: number }>();
    const missedNums: number[] = [];
    questions.forEach((q, idx) => {
      const g = (q as { skillGroup?: string }).skillGroup || 'Acceleration units';
      const entry = groups.get(g) ?? { right: 0, total: 0 };
      entry.total += 1;
      if (picks[idx] === q.answer) entry.right += 1;
      else missedNums.push(idx + 1);
      groups.set(g, entry);
    });
    const groupRows = Array.from(groups.entries());
    const guidance =
      missedNums.length === 0
        ? `Great job — you answered all ${questions.length} questions correctly. Your original assignment mark stays at ${scoreSummary.score}/${scoreSummary.max}.`
        : `Review question ${missedNums[0]}. Convert minutes to seconds before calculating acceleration. Your original assignment mark stays at ${scoreSummary.score}/${scoreSummary.max}.`;

    return (
      <View style={styles.pracCard}>
        <Text style={styles.pracHeading}>Practice complete</Text>

        <View style={styles.resultTopRow}>
          <Text style={styles.resultBig}>{`${correctTotal} / ${questions.length}`}</Text>
          <View style={styles.pracOnlyPill}>
            <Text style={styles.pracOnlyText}>{`${pct}% · Practice only`}</Text>
          </View>
        </View>

        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${pct}%` }]} />
        </View>

        <View style={styles.groupList}>
          {groupRows.map(([name, stat], idx) => {
            const perfect = stat.right === stat.total;
            return (
              <View key={name} style={[styles.groupRow, idx > 0 && styles.rowBorder]}>
                <View style={[styles.tile, { backgroundColor: perfect ? TEAL_SOFT : BLUE_SOFT }]}>
                  <Icon name={perfect ? 'check' : 'target'} size={15} color={perfect ? TEAL_TEXT : NAVY} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.groupTitle}>{name}</Text>
                  <Text style={styles.groupSub}>{`${stat.right} of ${stat.total} correct`}</Text>
                </View>
              </View>
            );
          })}
        </View>

        <View style={styles.explainBox}>
          <Text style={styles.explainText}>{guidance}</Text>
        </View>

        <View style={styles.resultFooter}>
          <Pressable style={styles.outlineBtn} onPress={startReview} accessibilityRole="button">
            <Text style={styles.outlineBtnText}>Review answers</Text>
          </Pressable>
          <Pressable style={styles.nextQBtn} onPress={retry} accessibilityRole="button">
            <Text style={styles.nextQBtnText}>Retry practice</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  // Screen 15: Active Remedial Question
  const q = questions[Math.min(step, questions.length - 1)];
  const pick = picks[step];
  const progressPct = Math.round(((step + 1) / questions.length) * 100);
  const explanation =
    (q as { explanation?: string }).explanation ||
    'Correct. Divide the change in velocity by elapsed time. The units are metres per second squared.';

  return (
    <View style={styles.pracCard}>
      <View style={styles.pracTopRow}>
        <View>
          <Text style={styles.pracHeading}>{f.nextStepsSummary || 'Units of acceleration'}</Text>
          <Text style={styles.pracStepText}>
            {reviewing ? `Reviewing question ${step + 1} of ${questions.length}` : `Question ${step + 1} of ${questions.length}`}
          </Text>
        </View>
        <View style={styles.accuracyPill}>
          <Text style={styles.accuracyPillText}>Accuracy</Text>
        </View>
      </View>

      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${progressPct}%` }]} />
      </View>

      <Text style={styles.questionText}>{q.text}</Text>

      <View style={styles.optList}>
        {q.options.map((opt, idx) => {
          const answered = pick != null;
          const isRight = answered && idx === q.answer;
          const isWrong = answered && pick === idx && idx !== q.answer;
          const tileBg = isRight ? TEAL_SOFT : isWrong ? RED_SOFT : idx === 3 ? TEAL_SOFT : BLUE_SOFT;
          const ringColor = isRight ? TEAL_TEXT : isWrong ? RED_TEXT : idx === 3 ? TEAL_TEXT : NAVY;
          return (
            <Pressable
              key={`${opt}-${idx}`}
              style={[styles.optRow, idx > 0 && styles.rowBorder]}
              disabled={answered}
              onPress={() => pickOption(idx)}
              accessibilityRole="button"
              accessibilityLabel={opt}>
              <View style={[styles.tile, { backgroundColor: tileBg }]}>
                <View style={[styles.radioRing, { borderColor: ringColor }]}>
                  {isRight ? <Icon name="check" size={10} color={TEAL_TEXT} /> : null}
                  {isWrong ? <Icon name="close" size={10} color={RED_TEXT} /> : null}
                </View>
              </View>
              <Text style={styles.optLabel}>{opt}</Text>
              {isRight ? (
                <View style={styles.correctPill}>
                  <Text style={styles.correctPillText}>Correct</Text>
                </View>
              ) : isWrong ? (
                <View style={styles.wrongPill}>
                  <Text style={styles.wrongPillText}>Try again</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {pick != null ? (
        <>
          <View style={styles.explainBox}>
            <Text style={styles.explainText}>{explanation}</Text>
          </View>
          <Pressable style={styles.nextQBtn} onPress={advance} accessibilityRole="button">
            <Icon name="arrowRight" size={14} color="#FFFFFF" />
            <Text style={styles.nextQBtnText}>
              {step === questions.length - 1 ? (reviewing ? 'Back to results' : 'See results') : 'Next question'}
            </Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  cardHeading: { fontSize: 16.5, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  graded: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: TEAL_SOFT,
  },
  gradedS: { paddingHorizontal: 10, paddingVertical: 3 },
  gradedText: { fontSize: 12.5, fontWeight: '700', color: TEAL_TEXT },
  gradedTextS: { fontSize: 12 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 20,
    paddingHorizontal: 24,
    paddingVertical: 18,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  bannerPhone: {
    padding: 18,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    gap: 10,
  },
  bannerPhoneTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scoreBig: { fontSize: 30, fontWeight: '800', color: INK, letterSpacing: -0.6 },
  bannerMid: { gap: 6, alignItems: 'flex-start' },
  verdictTitle: { fontSize: 16.5, fontWeight: '800', color: INK },
  cbcPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: TEAL_SOFT,
  },
  cbcPillText: { fontSize: 12, fontWeight: '700', color: TEAL_TEXT },
  revisitText: { fontSize: 13, fontWeight: '600', color: BODY },
  raceWrap: { gap: 14 },
  raceList: { gap: 0 },
  raceRow: { paddingVertical: 13, gap: 9 },
  rowBorder: { borderTopWidth: 1, borderTopColor: '#EDF2F7' },
  raceRowTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  critTitle: { fontSize: 14, fontWeight: '700', color: INK },
  critNote: { marginTop: 2, fontSize: 12.5, color: MUTED },
  scorePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 7, backgroundColor: TEAL_SOFT },
  scorePillWarn: { backgroundColor: AMBER_SOFT },
  scorePillText: { fontSize: 12, fontWeight: '700', color: TEAL_TEXT },
  scorePillTextWarn: { color: AMBER_TEXT },
  barTrack: { width: '100%', height: 5, borderRadius: 99, backgroundColor: '#E3ECF4', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 99, backgroundColor: TEAL },
  skillsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
  skillTag: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: 7, backgroundColor: '#EAF0F6' },
  skillTagText: { fontSize: 12, fontWeight: '600', color: INK },
  correctionCard: {
    padding: 18,
    borderRadius: 15,
    backgroundColor: SOFT_BG,
    gap: 10,
  },
  correctionTitle: { fontSize: 13.5, fontWeight: '700', color: INK },
  correctionFormula: {
    fontFamily: SERIF,
    fontStyle: 'italic',
    fontSize: 20,
    color: INK,
    textAlign: 'center',
    paddingVertical: 6,
  },
  teacherWrap: { gap: 14 },
  teacherTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  teacherAvatar: { width: 48, height: 48, borderRadius: 10, backgroundColor: '#E8EEF5' },
  teacherNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  teacherName: { fontSize: 14.5, fontWeight: '800', color: INK },
  teacherRole: { fontSize: 12.5, color: MUTED, marginTop: 1 },
  voiceCtrlRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 9,
    backgroundColor: NAVY,
  },
  playBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  voiceTime: { fontSize: 13, fontWeight: '600', color: INK, fontVariant: ['tabular-nums'] },
  speedPill: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedText: { fontSize: 12.5, fontWeight: '700', color: INK },
  waveBox: {
    width: '100%',
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  waveBar: { width: 2.5, borderRadius: 2 },
  commentBody: { fontSize: 13, lineHeight: 19.5, color: BODY },
  nextWrap: { gap: 14 },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { width: 36, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  nextItemTitle: { fontSize: 14, fontWeight: '700', color: INK },
  nextItemSub: { fontSize: 12, color: MUTED, marginTop: 1 },
  startPracBtn: {
    height: 36,
    paddingHorizontal: 15,
    borderRadius: 9,
    backgroundColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startPracText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  nextActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#EDF2F7',
  },
  outlineBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: { fontSize: 13, fontWeight: '600', color: INK },
  pracCard: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    padding: 24,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    gap: 14,
  },
  pracTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  pracHeading: { fontSize: 17, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  pracStepText: { fontSize: 13, color: MUTED, marginTop: 4 },
  accuracyPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8, backgroundColor: SOFT_BG },
  accuracyPillText: { fontSize: 12, fontWeight: '700', color: NAVY },
  questionText: { fontSize: 15.5, fontWeight: '800', color: INK, lineHeight: 22, marginTop: 4 },
  optList: { gap: 0 },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13 },
  radioRing: {
    width: 17,
    height: 17,
    borderRadius: 8.5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optLabel: { flex: 1, fontSize: 14, fontWeight: '700', color: INK },
  correctPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 7, backgroundColor: TEAL_SOFT },
  correctPillText: { fontSize: 12, fontWeight: '700', color: TEAL_TEXT },
  wrongPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 7, backgroundColor: RED_SOFT },
  wrongPillText: { fontSize: 12, fontWeight: '700', color: RED_TEXT },
  explainBox: { padding: 15, borderRadius: 10, backgroundColor: SOFT_BG },
  explainText: { fontSize: 13, lineHeight: 19.5, color: INK },
  nextQBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 9,
    backgroundColor: NAVY,
    justifyContent: 'center',
  },
  nextQBtnText: { fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' },
  resultTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  resultBig: { fontSize: 34, fontWeight: '800', color: INK, letterSpacing: -0.6 },
  pracOnlyPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8, backgroundColor: TEAL_SOFT },
  pracOnlyText: { fontSize: 12.5, fontWeight: '700', color: TEAL_TEXT },
  groupList: { gap: 0 },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13 },
  groupTitle: { fontSize: 14, fontWeight: '700', color: INK },
  groupSub: { fontSize: 12.5, color: MUTED, marginTop: 2 },
  resultFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 },
});
