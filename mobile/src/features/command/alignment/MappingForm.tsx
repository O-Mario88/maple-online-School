/**
 * Adding a mapping: the class and subject (from the level's programme), the topic and its outcomes, the
 * part of the resource, and the generic skills, values and cross-cutting issues it builds. Choices come
 * from the curriculum only, so nothing is invented; the API checks them again.
 */
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Body, Button, Chip, ChipRow, ErrorText, Field, Segmented, Type } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import {
  checkMappingDraft,
  emptyDraft,
  mappingInput,
  PART_KINDS,
  PART_NAMES,
  toggled,
  type AlignmentMappingInput,
  type AlignmentReview,
  type MappingDraft,
  type PartKind,
} from '@/lib/curriculum/alignment';
import type { FrameworkElement, ProgrammeLevel } from '@/lib/curriculum/programme';
import { useProgramme } from '@/lib/curriculum/queries';

import { useOutcomes, useTopics } from './alignment-api';

const COUNTRY = 'UG';

const ELEMENT_GROUPS: readonly { kind: FrameworkElement['kind']; title: string }[] = [
  { kind: 'key_learning_outcome', title: 'Key Learning Outcomes' },
  { kind: 'generic_skill', title: 'Generic skills' },
  { kind: 'value', title: 'Values' },
  { kind: 'cross_cutting_issue', title: 'Cross-cutting issues' },
];

interface MappingFormProps {
  review: AlignmentReview;
  onAdd: (input: AlignmentMappingInput) => Promise<unknown>;
  error?: string;
}

export function MappingForm({ review, onAdd, error }: MappingFormProps) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button label="Add a mapping" variant="secondary" icon="plus" onPress={() => setOpen(true)} />;
  return <DraftForm review={review} onAdd={onAdd} error={error} onDone={() => setOpen(false)} />;
}

function levelOf(levels: readonly ProgrammeLevel[], id: number): ProgrammeLevel | undefined {
  return levels.find((l) => l.id === id);
}

interface DraftFormProps extends MappingFormProps {
  onDone: () => void;
}

function DraftForm({ review, onAdd, error, onDone }: DraftFormProps) {
  const programme = useProgramme(COUNTRY);
  const level = levelOf(programme.data?.tracks.flatMap((t) => t.levels) ?? [], review.level.id);
  const [draft, setDraft] = useState<MappingDraft>(emptyDraft);
  const [problem, setProblem] = useState<string | null>(null);
  const topics = useTopics(draft.classId, draft.subjectId);
  const outcomes = useOutcomes(draft.topicId);
  const set = (change: Partial<MappingDraft>) => {
    setDraft((d) => ({ ...d, ...change }));
    setProblem(null);
  };
  const chosenClass = level?.classes.find((c) => c.id === draft.classId);

  const submit = async () => {
    const wrong = checkMappingDraft(draft);
    if (wrong) {
      setProblem(wrong);
      return;
    }
    try {
      await onAdd(mappingInput(draft));
      onDone();
    } catch {
      // The API's reason shows through `error`.
    }
  };

  return (
    <View style={styles.form}>
      <Type role="cardTitle">New mapping</Type>
      <Pick title="Class">
        {(level?.classes ?? []).map((c) => (
          <Chip key={c.id} label={c.name} selected={draft.classId === c.id} onPress={() => set({ classId: c.id, subjectId: null, topicId: null, competencyIds: [] })} />
        ))}
      </Pick>
      {chosenClass ? (
        <Pick title="Subject">
          {chosenClass.subjects.map((s) => (
            <Chip key={s.id} label={s.name} selected={draft.subjectId === s.id} onPress={() => set({ subjectId: s.id, topicId: null, competencyIds: [] })} />
          ))}
        </Pick>
      ) : null}
      {draft.subjectId !== null ? (
        <Pick title="Topic">
          <Chip label="The whole subject" selected={draft.topicId === null} onPress={() => set({ topicId: null, competencyIds: [] })} />
          {(topics.data ?? []).map((t) => (
            <Chip key={t.id} label={t.name} selected={draft.topicId === t.id} onPress={() => set({ topicId: t.id, competencyIds: [] })} />
          ))}
        </Pick>
      ) : null}
      {draft.subjectId !== null && topics.data?.length === 0 ? <Body muted>This class has no topics in this subject yet; map it to the whole subject.</Body> : null}
      {(outcomes.data ?? []).length > 0 ? (
        <Pick title="Outcomes it covers">
          {(outcomes.data ?? []).map((c) => (
            <Chip key={c.id} label={c.description} selected={draft.competencyIds.includes(c.id)} onPress={() => set({ competencyIds: toggled(draft.competencyIds, c.id) })} />
          ))}
        </Pick>
      ) : null}
      <Segmented<PartKind>
        label="Part of the resource"
        options={PART_KINDS.map((k) => ({ value: k, label: PART_NAMES[k] }))}
        value={draft.partKind}
        onChange={(k) => set({ partKind: k })}
      />
      {draft.partKind !== 'whole' ? <Field label={`Which ${draft.partKind}`} value={draft.partLabel} onChangeText={(v) => set({ partLabel: v })} maxLength={200} /> : null}
      <Field label="Pages" hint="A page or a range, such as 12–30. Leave it empty for none." value={draft.pages} onChangeText={(v) => set({ pages: v })} />
      {draft.partKind === 'question' ? <Field label="Marks" value={draft.marks} onChangeText={(v) => set({ marks: v })} keyboardType="number-pad" /> : null}
      {ELEMENT_GROUPS.map((g) => {
        const items = (level?.curriculum?.elements ?? []).filter((e) => e.kind === g.kind);
        if (items.length === 0) return null;
        return (
          <Pick key={g.kind} title={g.title}>
            {items.map((e) => (
              <Chip key={e.id} label={e.name} selected={draft.elementIds.includes(e.id)} onPress={() => set({ elementIds: toggled(draft.elementIds, e.id) })} />
            ))}
          </Pick>
        );
      })}
      <ErrorText message={problem ?? error} />
      <View style={styles.actions}>
        <Button label="Cancel" variant="tertiary" onPress={onDone} />
        <Button label="Add mapping" onPress={submit} busyLabel="Adding…" />
      </View>
    </View>
  );
}

function Pick({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Type role="label">{title}</Type>
      <ChipRow>{children}</ChipRow>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.three, paddingTop: Spacing.two },
  group: { gap: Spacing.two },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two },
});
