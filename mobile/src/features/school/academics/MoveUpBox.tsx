/** The Headteacher's decision when a school's year is over: a class level at a time, each learner with what was recommended. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { LinkButton, PageButton, TextBox } from '@/features/learner/activity/parts';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { className, firstName, hasCondition, recommendWords, reviewLine } from '@/features/promotion/promotion';
import { DayBox } from '@/features/school/kit/DayBox';
import { Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import { dayMonthYear, schoolDay } from '@/lib/format/dates';
import { toast } from '@/lib/toast';
import { useWindowDimensions } from '@/lib/window-size';

import type { StructureLive } from './structure';
import { averageWords, cautions, type Choices, chosenFor, choicesOf, type Chosen, firstLevel, levelChip, missing, type MoveLearner, type MoveLevel, outcome, sent, undecided, type YearMove } from './year-move';

/** Below this the picker goes under the learner's name, where the columns no longer fit. */
const ROOM = 640;
/** How many learners a class shows at first. */
const ROWS = 30;
const CONDITION_MAX = 1000;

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
  const said = outcome(level, choices);
  const notes = cautions(level, choices, dayMonthYear);
  const pick = (id: number) => {
    setPicked(id);
    setProblem(null);
  };
  const choose = (next: Choices) => {
    setChoices(next);
    setProblem(null);
  };
  const approve = async () => {
    const body = sent(year, level, choices);
    if (!body) {
      setProblem(missing(level, choices));
      return;
    }
    const why = await live.moveUp(body);
    setProblem(why);
    if (why) return;
    setChoices({});
    toast(`Done for ${levelLabel(level.name)}: ${said}.`);
    if (undecided(year) === body.learners.length) onClose();
    else setPicked(0);
  };
  const footer = (
    <View style={st.foot}>
      {said ? <Text style={ui.text}>{`${said}. Parents and learners are told when you approve. Every decision is kept with your name and the date.`}</Text> : null}
      <Problem says={problem} />
      <PageButton label="Approve and tell families" block disabled={!said} onPress={approve} />
    </View>
  );
  return (
    <Drawer visible wide="table" title={`Move learners up to ${year.next_year}`} onClose={onClose} footer={footer}>
      {level.next ? (
        <View>
          {level.reviews.map((r) => (
            <Text key={r.class_id} style={ui.text}>
              {reviewLine(r)}
            </Text>
          ))}
        </View>
      ) : (
        <Text style={ui.text}>{`${levelLabel(level.name)} is the last class the school teaches, so its learners leave unless you choose otherwise.`}</Text>
      )}
      <View style={st.chips} accessibilityRole="radiogroup" accessibilityLabel="Class">
        {year.levels.map((l) => (
          <Tap key={l.id} role="radio" checked={l.id === level.id} label={levelChip(l)} onPress={() => pick(l.id)} style={[st.chip, l.id === level.id && st.chipOn]} hoverStyle={l.id === level.id ? undefined : st.chipHover}>
            <Text style={[st.chipText, l.id === level.id && st.chipTextOn]}>{levelChip(l)}</Text>
          </Tap>
        ))}
      </View>
      {level.next && level.streams.length === 0 && level.learners.length > 0 ? <Warning says={`The school has no ${levelLabel(level.next)} class yet. Add one under Grade Streams, then move these learners up.`} /> : null}
      {level.learners.length === 0 ? <Text style={ui.text}>{`No learner of ${levelLabel(level.name)} is waiting to be decided.`}</Text> : <Learners key={level.id} level={level} choices={choices} narrow={narrow} onChoose={choose} />}
      {notes.length ? <Warning says={notes.join(' ')} /> : null}
    </Drawer>
  );
}

function Warning({ says }: { says: string }) {
  return (
    <View style={st.warning}>
      <Text style={st.warned}>{says}</Text>
    </View>
  );
}

interface LearnersProps {
  readonly level: MoveLevel;
  readonly choices: Choices;
  readonly narrow: boolean;
  readonly onChoose: (c: Choices) => void;
}

function Learners({ level, choices, narrow, onChoose }: LearnersProps) {
  const [all, setAll] = useState(false);
  const shown = all ? level.learners : level.learners.slice(0, ROWS);
  const choose = (x: MoveLearner, next: Partial<Chosen>) => onChoose({ ...choices, [x.id]: { ...choices[x.id], ...next } });
  const row = (x: MoveLearner) => {
    const chosen = chosenFor(level, x, choices);
    const picker = <Picker level={level} x={x} chosen={chosen} onChoose={(next) => choose(x, next)} />;
    const condition = hasCondition(chosen.decision) ? <Condition x={x} chosen={chosen} onChoose={(next) => choose(x, next)} /> : null;
    const said = recommendWords(x.recommended) || 'Nothing yet';
    if (narrow)
      return (
        <View key={x.id} style={[st.line, st.stacked]}>
          <View style={st.pair}>
            <Text style={[ui.strong, ui.grow]}>{x.name}</Text>
            <Text style={st.value}>{averageWords(x)}</Text>
          </View>
          {level.next ? <Text style={ui.text}>{`Class teacher: ${said}${x.reason ? `. ${x.reason}` : ''}`}</Text> : null}
          {picker}
          {condition}
        </View>
      );
    return (
      <View key={x.id} style={st.line}>
        <View style={[st.row, st.top]}>
          <Text style={[ui.strong, st.learner, st.beside]}>{x.name}</Text>
          <Text style={[st.value, st.average, st.beside]}>{averageWords(x)}</Text>
          <View style={[st.teacher, st.beside]}>
            <Text style={ui.text}>{said}</Text>
            {x.reason ? <Text style={ui.quiet}>{x.reason}</Text> : null}
          </View>
          <View style={st.decision}>{picker}</View>
        </View>
        {condition ? <View style={st.under}>{condition}</View> : null}
      </View>
    );
  };
  return (
    <View>
      {narrow ? null : (
        <View style={[st.row, st.head]}>
          <Text style={[ui.label, st.learner]}>Learner</Text>
          <Text style={[ui.label, st.average]}>Average</Text>
          <Text style={[ui.label, st.teacher]}>Class teacher</Text>
          <Text style={[ui.label, st.decision]}>Your decision</Text>
        </View>
      )}
      {shown.map(row)}
      {shown.length < level.learners.length ? <LinkButton label={`Show ${level.learners.length - shown.length} more learners`} icon="chevronDown" onPress={() => setAll(true)} /> : null}
    </View>
  );
}

function Picker({ level, x, chosen, onChoose }: { level: MoveLevel; x: MoveLearner; chosen: Chosen; onChoose: (next: Partial<Chosen>) => void }) {
  const streams = level.streams.map((s) => ({ key: String(s.id), label: className(s.name) }));
  const up = chosen.decision !== '' && chosen.decision.startsWith('promote');
  return (
    <View style={ui.stackTight}>
      <SelectBox label={`Your decision for ${x.name}`} value={chosen.decision} options={choicesOf(level, x)} onChange={(decision) => onChoose({ decision })} />
      {(up || chosen.decision === 'conditional') && streams.length > 1 ? <SelectBox label={`${x.name}’s new class`} value={String(chosen.stream ?? '')} options={streams} onChange={(s) => onChoose({ stream: Number(s) })} /> : null}
    </View>
  );
}

/** What a conditional promotion or a remedial assessment asks of the learner, and by when. */
function Condition({ x, chosen, onChoose }: { x: MoveLearner; chosen: Chosen; onChoose: (next: Partial<Chosen>) => void }) {
  return (
    <View style={st.condition}>
      <View style={st.asked}>
        <TextBox label={`What ${firstName(x.name)} must do`} value={chosen.condition} maxLength={CONDITION_MAX} onChangeText={(condition) => onChoose({ condition })} />
      </View>
      <View style={st.by}>
        <DayBox snug label="By" value={chosen.due} min={schoolDay(new Date())} onChange={(due) => onChoose({ due })} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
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
  /** The words line up with the closed picker, and stay there when its list opens. */
  top: { alignItems: 'flex-start' },
  beside: { paddingTop: Space.sm },
  head: { backgroundColor: Maple.blueSelected },
  line: { borderBottomWidth: 1, borderBottomColor: Maple.border },
  under: { paddingHorizontal: Space.sm, paddingBottom: Space.sm },
  condition: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: Space.sm },
  asked: { flexGrow: 3, flexShrink: 1, flexBasis: 260, minWidth: 200 },
  by: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 140 },
  stacked: { gap: Space.xs, paddingVertical: Space.sm },
  pair: { flexDirection: 'row', gap: Space.sm },
  value: { ...TypeScale.bodySecondary, color: Maple.navy },
  learner: { flex: 1.1, minWidth: 0 },
  average: { flex: 0.6, minWidth: 0 },
  teacher: { flex: 1.3, minWidth: 0 },
  decision: { flex: 1.8, minWidth: 0 },
});
