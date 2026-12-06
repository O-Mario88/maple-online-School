import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useTopics } from '@/features/command/alignment/alignment-api';
import { Choice, Choices, FORM, FormLabel, FormRow, Input } from '@/features/shared/DesignForm';
import type { Outcome } from '@/features/teacher/activities/activities-api';
import { toggled } from '@/lib/curriculum/alignment';
import type { ProgrammeLevel } from '@/lib/curriculum/programme';
import { useProgramme } from '@/lib/curriculum/queries';
import { MAX_SUPPLEMENTARY, type Placement } from '@/lib/library/review';

const COUNTRY = 'UG';

interface Props {
  placement: Placement;
  onChange: (next: Placement) => void;
  /** The chosen official topic's outcomes (the parent loads them, as its check needs them too). */
  outcomes: readonly Outcome[];
  outcomesLoading: boolean;
}

function levelOf(levels: readonly ProgrammeLevel[], classId: number | null): number | null {
  return levels.find((l) => l.classes.some((c) => c.id === classId))?.id ?? null;
}

/**
 * Where an item fits on the curriculum (§44, docs/curriculum-cbc.md 6c): level, class, subject, then one of the
 * class's official topics with the outcomes it covers, or a supplementary topic its author names, shown apart.
 */
export function PlacementFields({ placement: p, onChange, outcomes, outcomesLoading }: Props) {
  const programme = useProgramme(COUNTRY);
  const levels = programme.data?.tracks.flatMap((t) => t.levels) ?? [];
  const [levelId, setLevelId] = useState<number | null>(null);
  const shownLevel = levelId ?? levelOf(levels, p.classLevel);
  const level = levels.find((l) => l.id === shownLevel);
  const cls = level?.classes.find((c) => c.id === p.classLevel);
  const topics = useTopics(p.classLevel, p.subject);
  const set = (patch: Partial<Placement>) => onChange({ ...p, ...patch });

  return (
    <View style={styles.box}>
      <Text style={styles.heading}>Where it fits on the curriculum</Text>
      <Text style={styles.hint}>Learners and reviewers find it by its class, subject and topic.</Text>
      {programme.isPending ? <ActivityIndicator color={FORM.blue} accessibilityLabel="Loading the curriculum" /> : null}
      <FormLabel>Level</FormLabel>
      <Choices>
        {levels.map((l) => (
          <Choice key={l.id} label={l.name} on={shownLevel === l.id} onPress={() => setLevelId(l.id)} />
        ))}
      </Choices>
      {level ? (
        <>
          <FormLabel>Class</FormLabel>
          <Choices>
            {level.classes.map((c) => (
              <Choice key={c.id} label={c.name} on={p.classLevel === c.id} onPress={() => set({ classLevel: c.id, subject: null, topic: null, outcomes: [] })} />
            ))}
          </Choices>
        </>
      ) : null}
      {cls ? (
        <>
          <FormLabel>Subject</FormLabel>
          <Choices>
            {cls.subjects.map((s) => (
              <Choice key={s.id} label={s.name} on={p.subject === s.id} onPress={() => set({ subject: s.id, topic: null, outcomes: [] })} />
            ))}
          </Choices>
        </>
      ) : null}
      {p.subject !== null ? (
        <>
          <FormLabel>Topic</FormLabel>
          {topics.isPending ? <ActivityIndicator color={FORM.blue} accessibilityLabel="Loading the topics" /> : null}
          <Choices>
            {(topics.data ?? []).map((t) => (
              <Choice key={t.id} label={t.name} on={!p.supplementary && p.topic === t.id} onPress={() => set({ topic: t.id, outcomes: [], supplementary: false })} />
            ))}
            <Choice label="Supplementary topic" on={p.supplementary} onPress={() => set({ supplementary: true, topic: null, outcomes: [] })} />
          </Choices>
          {topics.data?.length === 0 && !p.supplementary ? <Text style={styles.hint}>This class has no official topics in the subject yet. Name a supplementary topic.</Text> : null}
        </>
      ) : null}
      {p.supplementary ? (
        <FormRow>
          <Input label="Supplementary topic" value={p.supplementaryName} onChangeText={(supplementaryName) => set({ supplementaryName })} maxLength={MAX_SUPPLEMENTARY} placeholder="e.g. Using a microscope at home" />
        </FormRow>
      ) : null}
      {p.supplementary ? <Text style={styles.hint}>Shown apart from the official topics, so nobody mistakes it for one.</Text> : null}
      {!p.supplementary && p.topic !== null && outcomesLoading ? <ActivityIndicator color={FORM.blue} accessibilityLabel="Loading the outcomes" /> : null}
      {!p.supplementary && outcomes.length > 0 ? (
        <>
          <FormLabel>Learning outcomes it covers</FormLabel>
          <Choices multiple>
            {outcomes.map((o) => (
              <Choice key={o.id} multiple label={o.description} on={p.outcomes.includes(o.id)} onPress={() => set({ outcomes: toggled(p.outcomes, o.id) })} />
            ))}
          </Choices>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: FORM.line },
  heading: { fontSize: 15, fontWeight: '800', color: FORM.ink },
  hint: { fontSize: 12.5, lineHeight: 18, color: FORM.body },
});
