/** The Assessment tab: the criteria with their marks and levels, the mistakes to watch for, and how marks are given. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { IconTap, TextBox } from '@/features/learner/activity/parts';
import { CheckRow, SelectBox } from '@/features/teacher/marking/marking-parts';

import { type Criterion, emptyCriterion, freshId, labelOf, STEPS, totalMarks } from './form-page';
import { AddLink, FormCard, Half, LineList, Pair } from './form-parts';
import type { FormState } from './useActivityForm';

const PARTS: readonly { readonly key: Criterion['part']; readonly label: string }[] = [{ key: '', label: 'The whole activity' }, ...STEPS.map(({ key, label }) => ({ key, label })), { key: 'two', label: 'Part 2' }];
const LEVELS = [
  { key: 'further', label: 'Further practice' },
  { key: 'developing', label: 'Developing' },
  { key: 'demonstrating', label: 'Demonstrating' },
] as const;
const MAX_CRITERIA = 12;

function CriterionEditor({ s, c, at }: { s: FormState; c: Criterion; at: number }) {
  const [open, setOpen] = useState(c.name === '');
  const { draft, change, source } = s;
  const set = (patch: Partial<Criterion>) => change({ criteria: draft.criteria.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) });
  const says = c.name || `Criterion ${at + 1}`;
  const outcome = labelOf(source.lists.outcomes, c.outcome);
  return (
    <View style={styles.item}>
      <View style={ui.row}>
        <View style={ui.grow}>
          <Text style={ui.strong}>{says}</Text>
          <Text style={ui.quiet}>{[PARTS.find((p) => p.key === c.part)?.label, outcome].filter(Boolean).join(' · ')}</Text>
        </View>
        <Text style={ui.strong}>{c.marks ? `${c.marks} ${c.marks === '1' ? 'mark' : 'marks'}` : 'No marks'}</Text>
        <IconTap icon={open ? 'chevronUp' : 'edit'} label={open ? `Close ${says}` : `Edit ${says}`} onPress={() => setOpen(!open)} />
        <IconTap icon="trash" label={`Remove ${says}`} onPress={() => change({ criteria: draft.criteria.filter((x) => x.id !== c.id) })} />
      </View>
      {open ? (
        <>
          <Pair>
            <Half>
              <TextBox label="Criterion" value={c.name} maxLength={120} onChangeText={(name) => set({ name })} />
            </Half>
            <Half>
              <TextBox label="Marks" value={c.marks} keyboardType="number-pad" maxLength={3} onChangeText={(marks) => set({ marks })} />
            </Half>
          </Pair>
          <Pair>
            <Half>
              <SelectBox showLabel label="Marks which part" value={c.part} options={PARTS} onChange={(part) => set({ part })} />
            </Half>
            <Half>
              <SelectBox showLabel label="Learning outcome" value={c.outcome} options={[{ key: '', label: 'None' }, ...source.lists.outcomes.filter((o) => draft.outcomes.includes(o.key))]} onChange={(key) => set({ outcome: key })} />
            </Half>
          </Pair>
          <TextBox label="What to look for (learners read this too)" value={c.look} maxLength={400} onChangeText={(look) => set({ look })} />
          {LEVELS.map((l) => (
            <TextBox key={l.key} label={l.label} value={c.levels[l.key]} maxLength={400} onChangeText={(text) => set({ levels: { ...c.levels, [l.key]: text } })} />
          ))}
        </>
      ) : null}
    </View>
  );
}

export function AssessmentTab({ s }: { s: FormState }) {
  const { draft, change } = s;
  const { criteria, misconceptions } = draft;
  return (
    <>
      <FormCard title="Marking criteria" icon="clipboardCheck" aside={<Text style={ui.title}>{`${totalMarks(draft)} marks`}</Text>}>
        {criteria.map((c, i) => (
          <CriterionEditor key={c.id} s={s} c={c} at={i} />
        ))}
        {criteria.length < MAX_CRITERIA ? <AddLink label="Add criterion" onPress={() => change({ criteria: [...criteria, emptyCriterion(freshId(criteria, 'c'))] })} /> : null}
      </FormCard>
      <FormCard title="Marking rules" icon="settings">
        <View style={ui.stackTight}>
          <CheckRow label="Accept other correct methods" checked={draft.otherMethods} onChange={(otherMethods) => change({ otherMethods })} />
          <CheckRow label="Give marks for correct working when the answer is wrong" checked={draft.partMarks} onChange={(partMarks) => change({ partMarks })} />
          <CheckRow label="Let learners improve returned work" detail="The first mark is always kept." checked={draft.settings.improve} onChange={(improve) => s.changeSettings({ improve })} />
        </View>
      </FormCard>
      <FormCard title="Common mistakes" icon="alert" note="Shown beside the work when you mark it. Learners never see them.">
        <LineList
          label="Watch for"
          one="mistake"
          items={misconceptions}
          onAdd={(text) => change({ misconceptions: [...misconceptions, text.trim()] })}
          onEdit={(at, text) => change({ misconceptions: text.trim() ? misconceptions.map((m, i) => (i === at ? text.trim() : m)) : misconceptions.filter((_, i) => i !== at) })}
        />
      </FormCard>
    </>
  );
}

const styles = StyleSheet.create({
  item: { gap: Space.sm, padding: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border },
});
