/**
 * Part 2: the condition that changed, and the learner's answers to it. It opens once the first part is handed in;
 * that first answer stays as it was sent and is one tap away to read.
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { HandInFirst } from '@/features/learner/work/HandInFirst';

import { type Answer, changeDelta, money, type PartTwo, type Question, takesFiles, WORK_LIMITS } from './activity-page';
import { ui } from './page-style';
import { Done, LinkButton, useNarrow, Numbered, PageButton, PageCard, TextBox } from './parts';
import type { ActivityPageState } from './useActivityPage';
import { Files } from './WorkSteps';

function ChangeStrip({ change }: { change: NonNullable<PartTwo['change']> }) {
  const delta = change.showPercent ? changeDelta(change.from, change.to) : '';
  const narrow = useNarrow();
  return (
    <View style={styles.strip} accessible accessibilityLabel={`${change.label}: was ${money(change.from, change.currency)}, now ${money(change.to, change.currency)}`}>
      {change.picture ? <Image source={change.picture} decorative style={styles.stripPicture} contentFit="contain" /> : null}
      {change.picture && !narrow ? <View style={styles.stripRule} /> : null}
      <Text style={[styles.stripLabel, ui.grow]}>{change.label}</Text>
      <Text style={styles.was}>{money(change.from, change.currency)}</Text>
      <Icon name="arrowRight" size={20} color={Maple.navy} />
      <Text style={styles.now}>{money(change.to, change.currency)}</Text>
      {delta ? (
        <View style={styles.delta}>
          <Text style={styles.deltaText}>{delta}</Text>
        </View>
      ) : null}
    </View>
  );
}

interface QuestionProps {
  readonly s: ActivityPageState;
  readonly question: Question;
  readonly index: number;
  readonly open: boolean;
}

function QuestionBlock({ s, question, index, open }: QuestionProps) {
  const answer: Answer = s.answers[index] ?? {};
  const set = (next: Partial<Answer>) => s.answer(index, { ...answer, ...next });
  const where = `part2:${index + 1}`;
  const attach = takesFiles(s.view.support, where) ? s.attach : null;
  const files = <Files files={s.view.files.filter((f) => f.where === where)} adding={s.adding === where} onOpen={s.openFile} onRemove={open ? s.removeFile : null} />;
  if (question.kind === 'figures') {
    return (
      <Numbered number={index + 1} prompt={question.prompt}>
        <View style={styles.figures}>
          {question.fields.map((field) => (
            <View key={field.key} style={styles.figure}>
              <Text style={ui.label}>{field.label}</Text>
              <TextInput
                style={[ui.input, !open && ui.inputOff]}
                editable={open}
                keyboardType="numeric"
                maxLength={WORK_LIMITS.figure}
                inputMode="numeric"
                accessibilityLabel={field.label}
                value={answer.figures?.[field.key] ?? ''}
                onChangeText={(text) => set({ figures: { ...answer.figures, [field.key]: text.replace(/[^0-9.,-]/g, '') } })}
              />
            </View>
          ))}
        </View>
        {attach && open ? <LinkButton label="Attach working" icon="paperclip" lead onPress={() => attach(where, 'file')} /> : null}
        {files}
      </Numbered>
    );
  }
  if (question.kind === 'choice') {
    const options = (
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={question.prompt}>
        {question.options.map((o) => {
          const on = answer.choice === o;
          return (
            <Tap key={o} role="radio" checked={on} disabled={!open} onPress={() => set({ choice: o })} label={o} style={styles.option}>
              <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioCore} /> : null}</View>
              <Text style={ui.text}>{o}</Text>
            </Tap>
          );
        })}
      </View>
    );
    return (
      <Numbered number={index + 1} prompt={question.prompt} aside={options}>
        <TextBox label={`Why: ${question.prompt}`} hideLabel placeholder={question.placeholder} tall maxLength={WORK_LIMITS.secondText} editable={open} value={answer.text ?? ''} onChangeText={(text) => set({ text })} />
      </Numbered>
    );
  }
  return (
    <Numbered number={index + 1} prompt={question.prompt}>
      <TextBox
        label={question.prompt}
        hideLabel
        placeholder={question.placeholder}
        tall
        maxLength={WORK_LIMITS.secondText}
        editable={open}
        value={answer.text ?? ''}
        onChangeText={(text) => set({ text })}
      />
      {files}
    </Numbered>
  );
}

/** Whether every question of the second part has something in it. */
function answered(questions: readonly Question[], answers: readonly Answer[]): boolean {
  return questions.every((q, i) => {
    const a = answers[i] ?? {};
    if (q.kind === 'figures') return q.fields.every((f) => (a.figures?.[f.key] ?? '').trim() !== '');
    if (q.kind === 'choice') return Boolean(a.choice) && (a.text ?? '').trim() !== '';
    return (a.text ?? '').trim() !== '';
  });
}

export function PartTwoTab({ s, part }: { s: ActivityPageState; part: PartTwo }) {
  const open = !part.handedIn && s.view.status !== 'assessed';
  const narrow = useNarrow();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <PageCard title={part.title} icon="truck" wide>
        <Text style={styles.intro}>{part.intro}</Text>
        {part.change ? <ChangeStrip change={part.change} /> : null}
        <View style={styles.sent}>
          <Done />
          <Icon name="lock" size={18} color={Maple.navy} />
          <Text style={[ui.text, styles.sentText]}>Part 1 submitted</Text>
          {narrow ? null : <View style={styles.sentRule} />}
          <LinkButton label="View original response" icon="arrowUpRight" onPress={() => s.setTab('activity')} />
        </View>
      </PageCard>
      <PageCard title={part.heading} icon="edit" wide>
        {part.handedIn ? (
          <View style={styles.sent}>
            <Done />
            <Text style={[ui.text, ui.grow]}>Part 2 is submitted. Your teacher marks both parts together.</Text>
          </View>
        ) : null}
        {part.questions.map((q, i) => (
          <QuestionBlock key={i} s={s} question={q} index={i} open={open} />
        ))}
        {s.error ? (
          <Text style={ui.error} accessibilityLiveRegion="polite">
            {s.error}
          </Text>
        ) : null}
        {open ? (
          <View style={ui.between}>
            <PageButton label="Save draft" icon="save" look="quiet" onPress={s.savePartTwo} />
            <PageButton label="Submit Part 2" forward disabled={!answered(part.questions, s.answers)} onPress={() => setAsking(true)} />
          </View>
        ) : null}
      </PageCard>
      <HandInFirst
        visible={asking}
        title={`Hand in Part 2 of ${s.view.title}?`}
        says="You can’t change your answers after this."
        ways={[
          {
            label: 'Hand it in',
            onPress: () => {
              setAsking(false);
              void s.handInPartTwo();
            },
          },
          { label: 'Go back to my work', onPress: () => setAsking(false) },
        ]}
        onClose={() => setAsking(false)}
      />
    </>
  );
}

const RADIO = 22;
const RADIO_CORE = 10;

const styles = StyleSheet.create({
  intro: { ...TypeScale.body, color: Maple.navy },
  strip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Space.md, rowGap: Space.xs, paddingHorizontal: Space.lg, paddingVertical: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.goldSoft, backgroundColor: Maple.goldTint },
  stripPicture: { width: 76, height: 44 },
  stripRule: { width: 1, height: 36, backgroundColor: Maple.borderStrong },
  stripLabel: { ...TypeScale.body, color: Maple.navy, flexBasis: 180 },
  was: { ...TypeScale.body, color: Maple.body, textDecorationLine: 'line-through' },
  now: { ...TypeScale.sectionTitle, color: Maple.navy },
  delta: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.pill, backgroundColor: Maple.warning },
  deltaText: { ...TypeScale.label, fontWeight: '700', color: Maple.white },
  sent: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.md, paddingVertical: Space.xs, minHeight: 48, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border },
  sentText: { flexGrow: 1, flexShrink: 0 },
  sentRule: { width: 1, height: 20, backgroundColor: Maple.borderStrong },
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.lg },
  figure: { flexGrow: 1, flexBasis: 200, gap: Space.xxs },
  options: { flexDirection: 'row', alignItems: 'center', gap: Space.xl },
  option: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 28 },
  radio: { width: RADIO, height: RADIO, borderRadius: RADIO / 2, borderWidth: 2, borderColor: Maple.secondary, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.surface },
  radioOn: { borderColor: Maple.blue },
  radioCore: { width: RADIO_CORE, height: RADIO_CORE, borderRadius: RADIO_CORE / 2, backgroundColor: Maple.blue },
});
