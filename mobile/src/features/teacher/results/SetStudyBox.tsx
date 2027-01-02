/**
 * Set support, or a challenge, for the learners a result names: who it is for, what to study, and when it is done by and
 * checked again. Each thing chosen is set in the learner's plan as a record of its own. A small box in the middle of the
 * page, as Edwin asks of every box.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Chip, ChipRow, Loading, ToggleRow } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { CheckRow, Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import { schoolDay } from '@/lib/format/dates';
import { countOf } from '@/lib/plural';
import { toast } from '@/lib/toast';

import type { Audience, LeftOut, SetOutcome, Setting } from './results-api';
import { CHECK_AFTER, dayAfter, dayChoices, FINISH_IN, type Learner, optionKey, optionLine, type Purpose, type StudyOption, type StudyOptions, type Target } from './results-data';

export interface ClassChoice {
  readonly id: number;
  readonly title: string;
  readonly learners: number;
}

interface Props {
  readonly purpose: Purpose;
  readonly subject: string;
  /** The learners the result picks out for what it is on, and everyone who was given the work. */
  readonly picked: readonly Pick<Learner, 'id' | 'name' | 'percent'>[];
  readonly everyone: readonly Pick<Learner, 'id' | 'name' | 'percent'>[];
  readonly classes: readonly ClassChoice[];
  readonly targets: readonly Target[];
  readonly target: Target | null;
  readonly onTarget: (key: string) => void;
  readonly study: StudyOptions | null;
  readonly problem: string | null;
  readonly onSet: (s: Setting) => Promise<SetOutcome>;
  readonly onClose: () => void;
}

const WORDS = {
  support: { title: 'Set support', who: (n: number) => (n === 1 ? 'The one who needs it' : `The ${n} who need it`) },
  challenge: { title: 'Set a challenge', who: (n: number) => (n === 1 ? 'The one who is ready' : `The ${n} who are ready`) },
} as const;

function LeftOutList({ rows }: { rows: readonly LeftOut[] }) {
  return (
    <View style={st.part}>
      <Text style={st.label}>{`${countOf(new Set(rows.map((r) => r.name)).size, 'learner was', 'learners were')} left out`}</Text>
      {rows.map((r) => (
        <Text key={`${r.name}${r.reason}`} style={st.line}>
          <Text style={st.strong}>{r.name}</Text>
          {r.reason ? `: ${r.reason}` : ''}
          {r.what ? ` (${r.what})` : ''}
        </Text>
      ))}
    </View>
  );
}

export function SetStudyBox({ purpose, subject, picked, everyone, classes, targets, target, onTarget, study, problem, onSet, onClose }: Props) {
  const today = schoolDay(new Date());
  const [asked, setWho] = useState('picked');
  // Nobody may be picked out for what it is now set on.
  const who = asked === 'picked' && picked.length === 0 ? 'choose' : asked;
  const [chosen, setChosen] = useState<readonly number[]>([]);
  const [squad, setSquad] = useState('');
  // Null until the teacher changes it: Maple's own picks for whatever it is set on.
  const [ticked, setTicked] = useState<readonly string[] | null>(null);
  const [finish, setFinish] = useState(dayAfter(today, FINISH_IN));
  const [check, setCheck] = useState(dayAfter(today, FINISH_IN + CHECK_AFTER));
  const [tellParents, setTellParents] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [done, setDone] = useState<SetOutcome | null>(null);

  const words = WORDS[purpose];
  const squads = study?.squads ?? [];
  const options: readonly StudyOption[] = study?.options ?? [];
  const on = (o: StudyOption) => (ticked ? ticked.includes(optionKey(o)) : o.suggested);
  const setOn = options.filter(on);
  const inClass = classes.find((c) => who === `class:${c.id}`);
  const inSquad = who === 'squad' ? squads.find((s) => String(s.id) === squad) : undefined;
  const reach = inClass?.learners ?? inSquad?.learners ?? (who === 'picked' ? picked.length : who === 'choose' ? chosen.length : 0);
  const audience: Audience | null = inClass
    ? { class_id: inClass.id }
    : inSquad
      ? { squad_id: inSquad.id }
      : who === 'squad' || reach === 0
        ? null
        : { learners: who === 'picked' ? picked.map((l) => l.id) : [...chosen] };

  const pickFinish = (day: string) => {
    setFinish(day);
    if (check <= day) setCheck(dayAfter(day, CHECK_AFTER));
  };
  const save = async () => {
    if (!audience || !target || setOn.length === 0) return;
    setBusy(true);
    setFailed(null);
    try {
      const outcome = await onSet({ audience, purpose, subject, target, study: setOn, finish, check, tellParents });
      if (outcome.leftOut.length > 0 || outcome.learners === 0) setDone(outcome);
      else {
        toast(`Set for ${countOf(outcome.learners, 'learner')}. It is in their plan.`);
        onClose();
      }
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Not saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Drawer
        visible
        title={words.title}
        subtitle={done.learners === 0 ? 'Nothing was set.' : `Set for ${countOf(done.learners, 'learner')}. It is in their plan.`}
        onClose={onClose}
        footer={done.learners === 0 ? <Button label="Choose again" block onPress={() => setDone(null)} /> : <Button label="Done" block onPress={onClose} />}>
        {done.leftOut.length > 0 ? <LeftOutList rows={done.leftOut} /> : <Text style={st.line}>None of the learners you chose can be given this.</Text>}
      </Drawer>
    );
  }
  return (
    <Drawer
      visible
      title={words.title}
      onClose={onClose}
      footer={<Button label={reach > 0 ? `Set for ${countOf(reach, 'learner')}` : 'Choose who it is for'} block disabled={!audience || !target || setOn.length === 0 || busy} onPress={() => void save()} />}>
      <SelectBox label="What it is on" showLabel value={target?.key ?? ''} options={targets.map((t) => ({ key: t.key, label: t.label }))} onChange={(key) => { setTicked(null); onTarget(key); }} />

      <View style={st.part}>
        <Text style={st.label}>Who it is for</Text>
        <ChipRow>
          {picked.length > 0 ? <Chip label={words.who(picked.length)} selected={who === 'picked'} onPress={() => setWho('picked')} /> : null}
          <Chip label="Choose learners" selected={who === 'choose'} onPress={() => setWho('choose')} />
          {squads.length > 0 ? <Chip label="A squad" selected={who === 'squad'} onPress={() => setWho('squad')} /> : null}
          {classes.map((c) => (
            <Chip key={c.id} label={classes.length === 1 ? 'Whole class' : c.title} selected={who === `class:${c.id}`} onPress={() => setWho(`class:${c.id}`)} />
          ))}
        </ChipRow>
        {who === 'choose'
          ? everyone.map((l) => (
              <CheckRow
                key={l.id}
                label={l.name}
                detail={l.percent === null ? 'Not marked' : `${l.percent}%`}
                checked={chosen.includes(l.id)}
                onChange={(yes) => setChosen(yes ? [...chosen, l.id] : chosen.filter((id) => id !== l.id))}
              />
            ))
          : null}
        {who === 'squad' ? <SelectBox label="Squad" value={squad} options={squads.map((s) => ({ key: String(s.id), label: `${s.name} (${s.learners})` }))} onChange={setSquad} /> : null}
      </View>

      <View style={st.part}>
        <Text style={st.label}>What to study</Text>
        {target === null ? <Text style={st.line}>Choose what it is on first.</Text> : null}
        {target !== null && study === null && !problem ? <Loading label="Looking for study on it" /> : null}
        {target !== null && study !== null && options.length === 0 ? (
          <Text style={st.line}>Maple has nothing on this yet. Choose another topic, or set an assignment on it from Assignments.</Text>
        ) : null}
        {options.map((o) => (
          <CheckRow
            key={optionKey(o)}
            label={o.title}
            detail={optionLine(o)}
            checked={on(o)}
            onChange={(yes) => {
              const now = setOn.map(optionKey);
              setTicked(yes ? [...now, optionKey(o)] : now.filter((k) => k !== optionKey(o)));
            }}
          />
        ))}
      </View>

      <View style={st.days}>
        <View style={st.day}>
          <SelectBox label="Finish by" showLabel value={finish} options={dayChoices(today)} onChange={pickFinish} />
        </View>
        <View style={st.day}>
          <SelectBox label="Check again on" showLabel value={check} options={dayChoices(finish)} onChange={setCheck} />
        </View>
      </View>
      <ToggleRow label="Tell their parents, in plain words" initial value={tellParents} onChange={setTellParents} />
      <Problem says={failed ?? problem} />
    </Drawer>
  );
}

const st = StyleSheet.create({
  part: { gap: Space.xs },
  label: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  line: { ...TypeScale.bodySecondary, color: Maple.body },
  strong: { fontWeight: '700', color: Maple.navy },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  day: { flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 160 },
});
