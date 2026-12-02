/** Question 1 of a past paper (Dec 2026 reference): the question, its figure, an answer box, marking and the hint. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, Tap } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { type Mark, markAnswer } from '@/lib/past-paper';

import { CARD_SHADOW } from '../palette';
import type { Paper } from './paper';

const SYMBOLS = ['²', '³', '√', 'π', '×', '÷', '='] as const;
/** Exam questions are set in a book face, as on the printed paper. */
const PAPER_FACE = Platform.select({ web: 'Georgia, "Times New Roman", serif', ios: 'Georgia', default: 'serif' });
const PART_LABEL = 36;
const FIGURE = { width: 234, height: 176 } as const;

function Result({ mark, solution }: { mark: Mark; solution: readonly string[] }) {
  const [showSolution, setShowSolution] = useState(false);
  const full = mark.score === mark.outOf;
  return (
    <View style={[s.result, full ? s.resultGood : s.resultPart]} accessibilityLiveRegion="polite">
      <Text style={s.resultTitle}>{`${mark.score} / ${mark.outOf} marks`}</Text>
      {mark.parts.map((p) => (
        <View key={p.part} style={s.resultRow}>
          <Icon name={p.correct ? 'check' : 'close'} size={IconSize.inline} color={p.correct ? Maple.successText : Maple.errorText} />
          <Text style={s.body}>{p.part}</Text>
        </View>
      ))}
      <View style={s.resultActions}>
        <Button label={showSolution ? 'Hide the solution' : 'See the worked solution'} variant="tertiary" compact onPress={() => setShowSolution((v) => !v)} />
        <Button label="Save my progress →" variant="tertiary" compact onPress={() => router.push('/sign-up')} />
      </View>
      {showSolution
        ? solution.map((line) => (
            <Text key={line} style={s.body}>
              {line}
            </Text>
          ))
        : null}
    </View>
  );
}

/** Question 1, free: the question, its figure, an answer box, marking on the page and the worked solution. */
export function QuestionCard({ paper }: { paper: Paper }) {
  const q = paper.q1;
  const [answer, setAnswer] = useState('');
  const [mark, setMark] = useState<Mark | null>(null);
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);
  const [maths, setMaths] = useState(false);
  const write = (text: string) => {
    setAnswer(text);
    setMark(null);
  };
  const submit = () => {
    if (answer.trim()) setMark(markAnswer(answer, q.expected));
  };

  return (
    <View style={s.card}>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header">
          Question 1
        </Text>
        <View style={s.free}>
          <Text style={s.freeText}>● Free Question</Text>
        </View>
        <View style={s.flex} />
        <Text style={s.marks}>{`(${q.marks} marks)`}</Text>
      </View>
      {q.parts.map((p, i) => (
        <View key={p.label || i} style={s.part}>
          <View style={s.partRow}>
            {p.label ? <Text style={[s.question, s.partLabel]}>{p.label}</Text> : null}
            <Text style={[s.question, s.flex]}>{p.text}</Text>
          </View>
          {i === 0 && q.figure ? <Image source={q.figure} style={s.figure} contentFit="contain" accessibilityLabel={q.figureLabel || 'The figure for this question'} /> : null}
        </View>
      ))}
      <View style={s.editor}>
        <View style={s.toolbar}>
          <Tap label={maths ? 'Switch to normal text' : 'Switch to maths symbols'} onPress={() => setMaths(!maths)} style={s.tool}>
            <Text style={s.toolText}>{maths ? 'Maths' : 'Normal text'}</Text>
            <Icon name="chevronDown" size={14} color={Maple.body} />
          </Tap>
          <Tap label="Bold" selected={bold} onPress={() => setBold(!bold)} style={s.tool}>
            <Icon name="bold" size={IconSize.inline} color={bold ? Maple.blue : Maple.body} />
          </Tap>
          <Tap label="Italic" selected={italic} onPress={() => setItalic(!italic)} style={s.tool}>
            <Icon name="italic" size={IconSize.inline} color={italic ? Maple.blue : Maple.body} />
          </Tap>
          <Tap label="Insert sum sign" onPress={() => write(`${answer}Σ`)} style={s.tool}>
            <Icon name="sigma" size={IconSize.inline} color={Maple.body} />
          </Tap>
          <Tap label="Insert square root" onPress={() => write(`${answer}√`)} style={s.tool}>
            <Text style={s.toolText}>√</Text>
          </Tap>
        </View>
        <TextInput
          style={[s.input, bold && s.bold, italic && s.italic]}
          value={answer}
          onChangeText={write}
          multiline
          placeholder="Type your answer here..."
          placeholderTextColor={Maple.secondary}
          accessibilityLabel="Your answer to question 1"
        />
        <View style={s.editorFoot}>
          <Button label="Math input" icon="calculator" variant="secondary" compact onPress={() => setMaths(!maths)} accessibilityHint={maths ? 'Hides the maths symbols' : 'Shows maths symbols to insert'} />
          {maths
            ? SYMBOLS.map((sym) => (
                <Tap key={sym} label={`Insert ${sym}`} onPress={() => write(answer + sym)} style={s.sym}>
                  <Text style={s.toolText}>{sym}</Text>
                </Tap>
              ))
            : null}
          <View style={s.flex} />
          <Button label="Submit Answer" disabled={!answer.trim()} onPress={submit} />
        </View>
      </View>
      {mark ? <Result mark={mark} solution={q.solution} /> : null}
    </View>
  );
}

/** "Need a hint?": Question 1's hint is free; the rest come with an account. */
export function HintCard({ hint }: { hint: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.hint}>
      <View style={s.hintHead}>
        <Icon name="bulb" size={IconSize.feature} color={Maple.warning} />
        <View style={s.flex}>
          <Text style={s.hintTitle}>Need a hint?</Text>
          <Text style={s.body}>{open ? hint : 'Get guided hints and step-by-step solutions with a Maple account.'}</Text>
        </View>
      </View>
      <Button label={open ? 'Hide hint' : 'Show Hint (free for Question 1)'} variant="secondary" block onPress={() => setOpen((v) => !v)} />
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: Space.lg, padding: Space.xl, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Space.sm, rowGap: Space.xxs },
  title: { ...TypeScale.displayCard, color: Maple.navy, flexShrink: 0 },
  free: { paddingHorizontal: Space.xs + 2, paddingVertical: Space.xxs / 2, borderRadius: Radii.control / 2, backgroundColor: Maple.successSoft },
  freeText: { ...TypeScale.meta, fontWeight: '600', color: Maple.successText },
  marks: { ...TypeScale.bodySecondary, color: Maple.secondary, flexShrink: 0 },
  part: { gap: Space.md },
  partRow: { flexDirection: 'row' },
  partLabel: { width: PART_LABEL },
  question: { ...TypeScale.body, lineHeight: 26, color: Maple.navy, fontFamily: PAPER_FACE },
  figure: { ...FIGURE, marginLeft: PART_LABEL + Space.lg },
  editor: { borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, overflow: 'hidden' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: Space.lg, paddingHorizontal: Space.md, paddingVertical: Space.xxs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tool: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingVertical: Space.xxs },
  toolText: { ...TypeScale.bodySecondary, color: Maple.body },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  input: { ...TypeScale.body, minHeight: 96, padding: Space.md, color: Maple.navy, textAlignVertical: 'top' },
  editorFoot: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs, padding: Space.sm },
  sym: { paddingHorizontal: Space.xs, paddingVertical: Space.xxs / 2, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  result: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card },
  resultGood: { backgroundColor: Maple.successSoft },
  resultPart: { backgroundColor: Maple.warningSoft },
  resultTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  resultActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  body: { ...TypeScale.bodySecondary, color: Maple.body, flexShrink: 1 },
  hint: { gap: Space.md, padding: Space.lg, borderRadius: Radii.card, backgroundColor: Maple.warningSoft },
  hintHead: { flexDirection: 'row', gap: Space.sm },
  hintTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
});
