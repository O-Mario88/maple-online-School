/** Move learners up when a school's year is over: a class at a time, each learner up, staying or leaving. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PageButton } from '@/features/learner/activity/parts';
import { Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import { toast } from '@/lib/toast';
import { useWindowDimensions } from '@/lib/window-size';

import type { StructureLive } from './structure';
import { averageWords, type Choices, choicesOf, firstLevel, levelChip, moveLabel, type MoveLearner, type MoveLevel, outcome, sent, startsWith, undecided, type YearMove } from './year-move';

/** Below this the picker goes under the learner's name, where the three columns no longer fit. */
const ROOM = 520;

interface Props {
  readonly year: YearMove;
  readonly live: StructureLive;
  readonly onClose: () => void;
}

export function MoveUpBox({ year, live, onClose }: Props) {
  const narrow = useWindowDimensions().width < ROOM;
  const [picked, setPicked] = useState(0);
  const [choices, setChoices] = useState<Choices>({});
  const [problem, setProblem] = useState<string | null>(null);
  const level = year.levels.find((l) => l.id === picked) ?? year.levels.find((l) => l.id === firstLevel(year));
  if (!level) return null;
  const body = sent(year, level, choices);
  const said = outcome(level, choices);
  const pick = (id: number) => {
    setPicked(id);
    setProblem(null);
  };
  const move = async () => {
    if (!body) return;
    const why = await live.moveUp(body);
    setProblem(why);
    if (why) return;
    toast(`Done for ${level.name}: ${said}.`);
    if (undecided(year) === level.learners.length) onClose();
    else setPicked(0);
  };
  const footer = (
    <View style={st.foot}>
      {said ? <Text style={st.text}>{`${said}. Past work and report cards stay with each learner.`}</Text> : null}
      <Problem says={problem} />
      <PageButton label={moveLabel(level)} block disabled={!body} onPress={move} />
    </View>
  );
  return (
    <Drawer visible wide title={`Move learners up to ${year.next_year}`} onClose={onClose} footer={footer}>
      <Text style={st.text}>Every learner moves to the next class unless you choose otherwise. Nothing moves until you press the button.</Text>
      <View style={st.chips} accessibilityRole="radiogroup" accessibilityLabel="Class">
        {year.levels.map((l) => (
          <Tap key={l.id} role="radio" checked={l.id === level.id} label={levelChip(l)} onPress={() => pick(l.id)} style={[st.chip, l.id === level.id && st.chipOn]} hoverStyle={l.id === level.id ? undefined : st.chipHover}>
            <Text style={[st.chipText, l.id === level.id && st.chipTextOn]}>{levelChip(l)}</Text>
          </Tap>
        ))}
      </View>
      {level.next && level.streams.length === 0 && level.learners.length > 0 ? (
        <View style={st.warning}>
          <Text style={st.warned}>{`The school has no ${level.next} class yet. Add one under Grade Streams, then move these learners up.`}</Text>
        </View>
      ) : null}
      {level.learners.length === 0 ? (
        <Text style={st.text}>{`No learner of ${level.name} is waiting to be moved.`}</Text>
      ) : (
        <Learners level={level} choices={choices} narrow={narrow} onChoose={setChoices} />
      )}
    </Drawer>
  );
}

function Learners({ level, choices, narrow, onChoose }: { level: MoveLevel; choices: Choices; narrow: boolean; onChoose: (c: Choices) => void }) {
  const options = choicesOf(level);
  const picker = (x: MoveLearner) => (
    <SelectBox label={`${x.name} next year`} value={choices[x.id] ?? startsWith(level, x)} options={options} onChange={(c) => onChoose({ ...choices, [x.id]: c })} />
  );
  if (narrow)
    return (
      <View>
        {level.learners.map((x) => (
          <View key={x.id} style={[st.line, st.stacked]}>
            <View style={st.pair}>
              <Text style={[st.name, st.grow]}>{x.name}</Text>
              <Text style={st.value}>{averageWords(x)}</Text>
            </View>
            {picker(x)}
          </View>
        ))}
      </View>
    );
  return (
    <View>
      <View style={[st.row, st.head]}>
        <Text style={[st.name, st.learner]}>Learner</Text>
        <Text style={[st.name, st.average]}>Year’s average</Text>
        <Text style={[st.name, st.next]}>Next year</Text>
      </View>
      {level.learners.map((x) => (
        <View key={x.id} style={[st.row, st.line]}>
          <Text style={[st.name, st.learner]}>{x.name}</Text>
          <Text style={[st.value, st.average]}>{averageWords(x)}</Text>
          <View style={st.next}>{picker(x)}</View>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  text: { ...TypeScale.bodySecondary, color: Maple.body },
  foot: { flex: 1, gap: Space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Space.md, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  chipOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  chipHover: { backgroundColor: Maple.blueSoft },
  chipText: { ...TypeScale.label, color: Maple.navy },
  chipTextOn: { color: Maple.white },
  warning: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.warningSoft },
  warned: { ...TypeScale.bodySecondary, color: Maple.warningText },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.sm, paddingVertical: Space.sm },
  head: { backgroundColor: Maple.blueSelected },
  line: { borderBottomWidth: 1, borderBottomColor: Maple.border },
  stacked: { gap: Space.xs, paddingVertical: Space.sm },
  pair: { flexDirection: 'row', gap: Space.sm },
  grow: { flex: 1, minWidth: 0 },
  name: { ...TypeScale.bodySecondary, fontWeight: '700', color: Maple.navy },
  value: { ...TypeScale.bodySecondary, color: Maple.navy },
  learner: { flex: 1.1, minWidth: 0 },
  average: { flex: 1.1, minWidth: 0 },
  next: { flex: 1.8, minWidth: 0 },
});
