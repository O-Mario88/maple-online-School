import { Image } from '@/components/picture';
import { router } from 'expo-router';
import { Fragment } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText } from '@/components/ui';
import { TextBox } from '@/features/learner/activity/parts';
import { DomainChip } from '@/features/learner/cbc/CbcParts';
import { formatClock, isAnswered } from '@/lib/exam';
import type { IconName } from '@/lib/icons';

import { opensWords } from './live-exam';
import type { Exam, ExamState, Question } from './useExam';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

export const INK = Maple.navy;
export const BODY = Maple.body;
export const BLUE = Maple.blue;
export const GREEN = Maple.successText;
export const RED = Maple.error;
export const ORANGE = Maple.warning;
export const MATH = Platform.select({ ios: 'Times New Roman', android: 'serif', default: '"Times New Roman", Georgia, serif' });
/** Under five minutes the clock turns red. */
const LOW_TIME = 5 * 60;
/** What the server keeps of one written answer. */
const MAX_WRITTEN = 10_000;
const SECTION_ICONS: readonly IconName[] = ['notes', 'clipboard', 'shield'];

export const letter = (i: number) => String.fromCharCode(65 + i);

/** Leaves the exam, closing it so the sitting left part-way is kept (opening the past papers on top would not). */
export function leaveExam() {
  if (router.canGoBack()) router.back();
  else router.replace('/learn/past-papers');
}

export function Crumbs({ items, phone = false }: { items: readonly string[]; phone?: boolean }) {
  return (
    <View style={styles.crumbs}>
      {phone ? (
        <Pressable onPress={leaveExam} accessibilityRole="link" accessibilityLabel="Back to past papers" hitSlop={8}>
          <Icon name="chevronLeft" size={13} color={BLUE} />
        </Pressable>
      ) : null}
      {items.map((t, i) => (
        <Fragment key={t}>
          {i > 0 ? <Icon name="chevronRight" size={12} color={INK} /> : null}
          <Text style={[styles.crumb, phone && styles.crumbP]} onPress={i === 0 ? leaveExam : undefined} accessibilityRole={i === 0 ? 'link' : 'text'}>
            {t}
          </Text>
        </Fragment>
      ))}
    </View>
  );
}

export function TimerCard({ left, phone = false }: { left: number; phone?: boolean }) {
  const low = left < LOW_TIME;
  const color = low ? RED : BLUE;
  return (
    <View style={phone ? styles.timerP : styles.timer} accessibilityRole="timer" accessibilityLabel={`${formatClock(left)} time remaining`}>
      <Icon name="timer" size={phone ? 22 : 40} color={color} />
      <View>
        <Text style={[phone ? styles.clockP : styles.clock, low && styles.low]}>{formatClock(left)}</Text>
        <Text style={phone ? styles.remainP : styles.remain}>Time Remaining</Text>
      </View>
    </View>
  );
}

export function SectionTabs({ exam, s }: { exam: Exam; s: ExamState }) {
  return (
    <View style={styles.sections} accessibilityRole="tablist">
      {exam.sections.map((sec, i) => {
        const on = sec.key === s.section;
        return (
          <Pressable key={sec.key} style={[styles.section, i === 2 && styles.sectionWide, on && styles.sectionOn]} onPress={() => s.setSection(sec.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <View style={styles.sectionIcon}>
              <Icon name={SECTION_ICONS[i]} size={17} color={BLUE} />
            </View>
            <View>
              <Text style={styles.sectionTitle}>{sec.title}</Text>
              <Text style={styles.sectionSub}>{sec.sub}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "4 marks". */
const marksOf = (q: Question) => `${q.marks ?? 1} ${(q.marks ?? 1) === 1 ? 'mark' : 'marks'}`;

export function QuestionHead({ s, phone = false }: { s: ExamState; phone?: boolean }) {
  const flagged = s.sheet.flagged.includes(s.q.n);
  return (
    <View style={styles.qHead}>
      <Text style={[styles.qTitle, phone && styles.qTitleP]} accessibilityRole="header">{`Question ${s.q.n} of ${s.total}`}</Text>
      {phone ? <View style={styles.flex} /> : null}
      {phone ? (
        <Pressable onPress={s.toggleFlag} accessibilityRole="switch" accessibilityState={{ checked: flagged }} accessibilityLabel="Flag for review" hitSlop={8}>
          <Icon name={flagged ? 'bookmarkOn' : 'bookmark'} size={18} color={flagged ? ORANGE : BODY} />
        </Pressable>
      ) : null}
      <DomainChip domain={s.q.domain} />
      <Text style={[styles.mark, phone && styles.markP]}>{marksOf(s.q)}</Text>
    </View>
  );
}

/** How an option is drawn: picked and waiting to be checked, or marked once checked. */
type Tone = 'picked' | 'chosen' | 'right' | 'wrong' | null;

function toneOf(q: Question, i: number, s: ExamState): Tone {
  const chosen = s.sheet.answers[q.n];
  if (chosen == null) return s.picked === i ? 'picked' : null;
  if (!s.marked) return chosen === i ? 'picked' : null;
  const mine = chosen === i;
  const right = i === q.answer;
  return mine && right ? 'chosen' : right ? 'right' : mine ? 'wrong' : null;
}

function Option({ q, i, s, phone }: { q: Question; i: number; s: ExamState; phone: boolean }) {
  const mine = (s.sheet.answers[q.n] ?? s.picked) === i;
  const tone = toneOf(q, i, s);
  const locked = s.done || s.checked;
  return (
    <Pressable
      style={[styles.option, phone && styles.optionP, (tone === 'chosen' || tone === 'picked') && styles.optChosen, tone === 'right' && styles.optRight, tone === 'wrong' && styles.optWrong]}
      onPress={() => s.choose(i)}
      disabled={locked}
      accessibilityRole="radio"
      accessibilityState={{ checked: mine, disabled: locked }}
      accessibilityLabel={`${letter(i)}. ${q.options[i]}${tone === 'chosen' || tone === 'right' ? ', correct answer' : tone === 'wrong' ? ', incorrect' : ''}`}>
      <View style={[styles.letter, phone && styles.letterP, (tone === 'chosen' || tone === 'picked') && styles.letterBlue, tone === 'wrong' && styles.letterRed]}>
        <Text style={[styles.letterText, (tone === 'chosen' || tone === 'picked' || tone === 'wrong') && styles.letterTextOn]}>{letter(i)}</Text>
      </View>
      <Text style={[styles.optText, phone && styles.optTextP, mine && styles.optTextOn]}>{q.options[i]}</Text>
      {tone === 'chosen' || tone === 'right' ? (
        <View style={[styles.badge, { backgroundColor: GREEN }]}>
          <Icon name="check" size={14} color={Maple.surface} />
        </View>
      ) : tone === 'wrong' ? (
        <View style={[styles.badge, { backgroundColor: RED }]}>
          <Icon name="close" size={13} color={Maple.surface} />
        </View>
      ) : null}
    </Pressable>
  );
}

const answersIn = (n: number) => (n === 1 ? '1 answer' : `${n} answers`);

/** Where a mock's answers are when Maple does not have them all, or that some came too late; nothing otherwise. */
function mockNote(s: ExamState): string | null {
  if (s.late > 0) return `${answersIn(s.late)} did not reach Maple before the time ran out, so ${s.late === 1 ? 'it was' : 'they were'} not ${s.written > 0 ? 'handed in' : 'marked'}.`;
  const waiting = Object.keys(s.waiting).length;
  if (waiting === 0 || s.done) return null;
  const where = s.onDevice ? `${answersIn(waiting)} saved on this device only.` : `${answersIn(waiting)} not saved yet. Keep this page open.`;
  return `${where} Maple sends ${waiting === 1 ? 'it' : 'them'} when your connection is back.`;
}

/** Submits the picked option for marking; gone once the question is checked or the paper is over. */
export function CheckAnswer({ s }: { s: ExamState }) {
  if (s.mock) return <ErrorText message={mockNote(s)} />;
  if (s.checked || s.done) return null;
  const written = s.q.kind === 'written';
  return (
    <>
      <Button label={written ? 'See the Marking Guide' : 'Check Answer'} icon="check" onPress={s.check} disabled={!isAnswered(s.picked) || s.marking} block />
      {s.markFailed ? <ErrorText message="Your answer could not be marked. Check your connection and try again." /> : null}
    </>
  );
}

/** Where a written question is answered; what was handed in, or compared with the guide, can't be changed. */
function Writing({ q, s, phone }: { q: Question; s: ExamState; phone: boolean }) {
  const words = s.sheet.answers[q.n] ?? s.picked;
  return (
    <View style={[styles.writing, phone && styles.writingP]}>
      <TextBox key={q.n} label="Your answer" tall multiline maxLength={MAX_WRITTEN} value={typeof words === 'string' ? words : ''} onChangeText={s.choose} editable={!s.done && !s.checked} placeholder="Show your working and write your answer." />
    </View>
  );
}

/** The question text, its diagram and the four options, marked once the answer is checked. */
export function QuestionBody({ s, phone = false }: { s: ExamState; phone?: boolean }) {
  const q = s.q;
  return (
    <>
      <Text style={[styles.qText, phone && styles.qTextP]}>{q.text}</Text>
      {q.figure ? <Image source={q.figure} style={phone ? styles.figureP : styles.figure} contentFit="contain" accessibilityLabel={q.figureLabel || `Figure for question ${q.n}`} /> : null}
      {q.kind === 'written' ? (
        <Writing q={q} s={s} phone={phone} />
      ) : (
        <View style={[styles.options, phone && styles.optionsP]} accessibilityRole="radiogroup">
          {q.options.map((o, i) => (
            <Option key={o} q={q} i={i} s={s} phone={phone} />
          ))}
        </View>
      )}
    </>
  );
}

/** What the answer box says while there is no mark to show. */
function idleNote(s: ExamState, chosen: boolean): string {
  const written = s.q.kind === 'written';
  if (s.done && s.held) {
    const marked = written && chosen && s.teacherMarks ? ' Your teacher marks this answer.' : '';
    return `${chosen ? 'Handed in' : 'Not answered'}.${marked} The solution opens ${s.held.opensOn.includes('T') ? 'at' : 'on'} ${opensWords(s.held.opensOn)}.`;
  }
  if (s.done && s.finished) return chosen ? 'Your answer is kept.' : 'Not answered.';
  if (s.done) return chosen ? 'Handed in. The marks are on their way.' : 'Not answered.';
  if (!s.mock && written) return 'Write your answer, then compare it with the marking guide.';
  if (!s.mock) return 'Choose an answer, then Check Answer to see it marked.';
  if (s.waiting[s.q.n] != null) return s.onDevice ? 'Answer saved on this device. You can change it until you submit.' : 'Answer not saved yet. Keep this page open.';
  return chosen ? 'Answer kept. You can change it until you submit.' : `${written ? 'Write your' : 'Choose an'} answer. You can change it until you submit.`;
}

/** The auto-marked result for the open question. */
export function AnswerBox({ s, phone = false }: { s: ExamState; phone?: boolean }) {
  const q = s.q;
  const chosen = s.sheet.answers[q.n];
  if (!isAnswered(chosen) || !s.marked) {
    return (
      <View style={[styles.answer, styles.answerIdle, phone && styles.answerP]}>
        <Text style={styles.answerSub}>{idleNote(s, isAnswered(chosen))}</Text>
      </View>
    );
  }
  if (q.kind === 'written')
    return (
      <View style={[styles.answer, styles.answerIdle, phone && styles.answerP]}>
        <Text style={styles.answerSub}>{s.finished?.says ? 'Your teacher marked this answer with the marking scheme.' : s.teacherMarks ? 'Your teacher marks this answer with the marking scheme.' : 'Compare your answer with the marking scheme and see which marks you earned.'}</Text>
      </View>
    );
  const right = chosen === q.answer;
  return (
    <View style={[styles.answer, !right && styles.answerWrong, phone && styles.answerP]} accessibilityLiveRegion="polite">
      <View style={[styles.answerIcon, phone && styles.answerIconP, !right && { backgroundColor: RED }]}>
        <Icon name={right ? 'check' : 'close'} size={phone ? 18 : 22} color={Maple.surface} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.answerTitle, phone && styles.answerTitleP]}>{`${right ? 'Correct Answer' : 'Not quite. Correct Answer'}: ${letter(q.answer)}. ${q.options[q.answer]}`}</Text>
        <Text style={[styles.answerSub, phone && styles.answerSubP]}>{q.summary}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  crumb: { fontSize: 12.5, color: BLUE },
  crumbP: { fontSize: 11.5 },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, height: 82, borderRadius: 10, backgroundColor: Maple.surface, shadowColor: Maple.navy, shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  clock: { fontSize: 25, fontWeight: '700', color: INK, fontVariant: ['tabular-nums'] },
  remain: { marginTop: 2, fontSize: 15, color: BODY },
  timerP: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  clockP: { fontSize: 13.5, fontWeight: '700', color: INK, fontVariant: ['tabular-nums'] },
  remainP: { fontSize: 7.5, color: BLUE },
  low: { color: RED },
  sections: { flexDirection: 'row', gap: 11 },
  section: { width: 264, height: 58, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, borderRadius: 6, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  sectionWide: { width: 274 },
  sectionOn: { borderWidth: 1.5, borderColor: BLUE, backgroundColor: Maple.blueSoft },
  sectionIcon: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 6, backgroundColor: Maple.blueSelected },
  sectionTitle: { fontSize: 13.5, fontWeight: '600', color: INK },
  sectionSub: { marginTop: 3, fontSize: 12.5, color: BODY },
  qHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qTitle: { fontSize: 16, fontWeight: '700', color: INK },
  qTitleP: { fontSize: 15 },
  mark: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 5, backgroundColor: Maple.blueSoft, fontSize: 12.5, color: BLUE, overflow: 'hidden' },
  markP: { fontSize: 11 },
  qText: { marginTop: 26, fontSize: 15, lineHeight: 23, color: Maple.navy },
  qTextP: { marginTop: 14, fontSize: 13.5, lineHeight: 20 },
  figure: { width: 258, height: 168, marginTop: 14, marginLeft: 23 },
  figureP: { width: 210, height: 137, marginTop: 6, marginLeft: 20 },
  writing: { marginTop: 23 },
  writingP: { marginTop: 10 },
  options: { gap: 10, marginTop: 23, marginLeft: 4 },
  optionsP: { gap: 7, marginTop: 10, marginLeft: 0 },
  option: { height: 43, flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 12, borderRadius: 5, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  optionP: { height: 40, gap: 16 },
  optChosen: { borderWidth: 1.5, borderColor: BLUE, backgroundColor: Maple.blueSoft },
  optRight: { borderWidth: 1.5, borderColor: GREEN, backgroundColor: Maple.successSoft },
  optWrong: { borderWidth: 1.5, borderColor: RED, backgroundColor: Maple.errorSoft },
  letter: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: Maple.blueSelected },
  letterP: { width: 24, height: 24 },
  letterBlue: { backgroundColor: BLUE },
  letterRed: { backgroundColor: RED },
  letterText: { fontSize: 13, fontWeight: '600', color: INK },
  letterTextOn: { color: Maple.surface },
  optText: { flex: 1, fontSize: 14, color: INK },
  optTextP: { fontSize: 13 },
  optTextOn: { fontWeight: '700' },
  badge: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  answer: { minHeight: 73, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 8, backgroundColor: Maple.successSoft },
  answerP: { minHeight: 60, gap: 12, paddingHorizontal: 12 },
  answerWrong: { backgroundColor: Maple.errorSoft },
  answerIdle: { backgroundColor: Maple.blueSoft },
  answerIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: GREEN },
  answerIconP: { width: 32, height: 32, borderRadius: 16 },
  answerTitle: { fontSize: 15, fontWeight: '700', color: Palette.green950b },
  answerTitleP: { fontSize: 13.5 },
  answerSub: { marginTop: 4, fontSize: 13, color: BODY },
  answerSubP: { fontSize: 12 },
});
