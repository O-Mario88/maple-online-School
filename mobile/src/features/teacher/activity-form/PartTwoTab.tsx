/** The Part 2 tab: a change to the situation learners meet only once Part 1 is in, what it asks, and what to mark it against. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { IconTap, TextBox } from '@/features/learner/activity/parts';
import { CheckRow, SelectBox } from '@/features/teacher/marking/marking-parts';

import { CHALLENGES, changeSays, type FormQuestion, freshId, QUESTION_KINDS } from './form-page';
import { AddLink, CellBox, FormCard, Half, LineList, Pair, TeacherOnly, Toggle } from './form-parts';
import type { FormState } from './useActivityForm';

const MAX_QUESTIONS = 6;
const MAX_PARTS = 4;

function QuestionEditor({ s, q, at }: { s: FormState; q: FormQuestion; at: number }) {
  const { questions } = s.draft.partTwo;
  const set = (patch: Partial<FormQuestion>) => s.changePartTwo({ questions: questions.map((x) => (x.id === q.id ? { ...x, ...patch } : x)) });
  return (
    <View style={styles.question}>
      <View style={[ui.row, styles.top]}>
        <View style={ui.grow}>
          <TextBox label={`Question ${at + 1}`} maxLength={400} value={q.prompt} onChangeText={(prompt) => set({ prompt })} />
        </View>
        <IconTap icon="trash" label={`Remove question ${at + 1}`} onPress={() => s.changePartTwo({ questions: questions.filter((x) => x.id !== q.id) })} />
      </View>
      <SelectBox label={`Answer to question ${at + 1}`} value={q.kind} options={QUESTION_KINDS} onChange={(kind) => set({ kind, parts: kind === q.kind ? q.parts : [] })} />
      {q.kind === 'text' ? null : (
        <LineList
          label={q.kind === 'figures' ? 'Figures to work out' : 'Answers to choose from'}
          one={q.kind === 'figures' ? 'figure' : 'answer'}
          max={MAX_PARTS}
          items={q.parts}
          onAdd={(text) => set({ parts: [...q.parts, text.trim()] })}
          onEdit={(i, text) => set({ parts: text.trim() ? q.parts.map((p, j) => (j === i ? text.trim() : p)) : q.parts.filter((_, j) => j !== i) })}
        />
      )}
    </View>
  );
}

function Results({ s }: { s: FormState }) {
  const { results } = s.draft.partTwo;
  const set = (at: number, patch: { label?: string; value?: string }) => s.changePartTwo({ results: results.map((r, i) => (i === at ? { ...r, ...patch } : r)) });
  return (
    <View style={ui.stack}>
      <View style={ui.row}>
        <Icon name="lock" size={20} color={Maple.navy} />
        <Text style={ui.label}>Correct results · Teacher only</Text>
      </View>
      {results.map((r, i) => (
        <View key={i} style={ui.row}>
          <CellBox label={`Result ${i + 1} name`} value={r.label} onChange={(label) => set(i, { label })} />
          <CellBox bold label={`${r.label || `Result ${i + 1}`} value`} value={r.value} onChange={(value) => set(i, { value })} />
          <IconTap icon="trash" label={`Remove result ${i + 1}`} onPress={() => s.changePartTwo({ results: results.filter((_, j) => j !== i) })} />
        </View>
      ))}
      <AddLink label="Add result" onPress={() => s.changePartTwo({ results: [...results, { label: '', value: '' }] })} />
    </View>
  );
}

function ChangeEditor({ s }: { s: FormState }) {
  const { change, showPercent } = s.draft.partTwo;
  const set = (patch: Partial<typeof change>) => s.changePartTwo({ change: { ...change, ...patch } });
  const says = changeSays(change);
  return (
    <View style={ui.stack}>
      <Pair>
        <Half>
          <TextBox label="What changes" value={change.label} maxLength={80} placeholder="Transport for beans" onChangeText={(label) => set({ label })} />
        </Half>
        <Half>
          <TextBox label="Currency (if money)" value={change.currency} maxLength={12} placeholder="UGX" onChangeText={(currency) => set({ currency })} />
        </Half>
        <Half>
          <TextBox label="For each (optional)" value={change.per} maxLength={30} placeholder="per bag" onChangeText={(per) => set({ per })} />
        </Half>
      </Pair>
      <Pair>
        <Half>
          <TextBox label="Original value" value={change.from} maxLength={16} keyboardType="numbers-and-punctuation" onChangeText={(from) => set({ from })} />
        </Half>
        <Half>
          <TextBox label="New value" value={change.to} maxLength={16} keyboardType="numbers-and-punctuation" onChangeText={(to) => set({ to })} />
        </Half>
      </Pair>
      {says ? (
        <View style={styles.sum}>
          <Icon name="percent" size={20} color={Maple.blueText} />
          <Text style={[ui.strong, ui.grow]}>{says}</Text>
        </View>
      ) : null}
      <CheckRow label="Show learners the percentage change" detail="Leave this off to let them work it out." checked={showPercent} onChange={(on) => s.changePartTwo({ showPercent: on })} />
    </View>
  );
}

export function PartTwoTab({ s }: { s: FormState }) {
  const { partTwo } = s.draft;
  const set = s.changePartTwo;
  const { questions } = partTwo;
  const head = <Toggle label="Include Part 2" on={partTwo.on} onChange={(on) => set({ on })} />;
  if (!partTwo.on) return <FormCard title="Part 2 · Changed conditions" icon="squarePen" aside={head} note="Turn this on to change one condition once Part 1 is in, and see whether learners can adapt." />;
  return (
    <>
      <FormCard title="Part 2 · Changed conditions" icon="squarePen" aside={head}>
        <TextBox label="Title" value={partTwo.title} maxLength={160} onChangeText={(title) => set({ title })} />
        <Pair>
          <Half>
            <SelectBox showLabel label="Challenge" value={partTwo.challenge} options={CHALLENGES} onChange={(challenge) => set({ challenge })} />
          </Half>
          <Half>
            <TextBox label="Minutes" value={partTwo.minutes} keyboardType="number-pad" maxLength={4} onChangeText={(minutes) => set({ minutes })} />
          </Half>
        </Pair>
        <TextBox label="The new situation" tall maxLength={2000} value={partTwo.intro} onChangeText={(intro) => set({ intro })} />
        <ChangeEditor s={s} />
      </FormCard>
      <FormCard title="Questions" icon="help">
        {questions.map((q, i) => (
          <QuestionEditor key={q.id} s={s} q={q} at={i} />
        ))}
        {questions.length < MAX_QUESTIONS ? <AddLink label="Add question" onPress={() => set({ questions: [...questions, { id: freshId(questions, 'q'), prompt: '', kind: 'text', parts: [] }] })} /> : null}
      </FormCard>
      <FormCard title="Marking guide" icon="book">
        <Results s={s} />
        <TeacherOnly label="Conclusions you accept" value={partTwo.conclusions} onChange={(conclusions) => set({ conclusions })} />
      </FormCard>
      <FormCard title="Release" icon="clock" note="Part 1 locks when it is handed in. Learners can still read it, and Part 2 is marked on its own.">
        <CheckRow label="Let Study Squads discuss Part 2 before it is handed in" checked={partTwo.squadBefore} onChange={(squadBefore) => set({ squadBefore })} />
      </FormCard>
    </>
  );
}

const styles = StyleSheet.create({
  question: { gap: Space.sm, padding: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border },
  top: { alignItems: 'flex-end' },
  sum: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
});
