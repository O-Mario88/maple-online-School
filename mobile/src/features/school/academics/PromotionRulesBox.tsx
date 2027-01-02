/** The school's promotion rules, one class level at a time: the targets Maple measures each learner against. */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ErrorText, Loading } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { LinkButton, PageButton } from '@/features/learner/activity/parts';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import type { Rules, RulesInput } from '@/features/promotion/promotion';
import { usePromotionRules, useSaveRules } from '@/features/promotion/promotion-api';
import { CheckRow, Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import { toast } from '@/lib/toast';

import type { Structure } from './structure';

type TargetKey = 'average' | 'outcomes' | 'compulsory' | 'projects' | 'assessments';
const TARGETS: readonly { readonly key: TargetKey; readonly label: string }[] = [
  { key: 'average', label: 'Year’s average' },
  { key: 'outcomes', label: 'Learning outcomes met' },
  { key: 'compulsory', label: 'Each compulsory subject' },
  { key: 'projects', label: 'Required projects done' },
  { key: 'assessments', label: 'Required assessments done' },
];
const COUNTRIES: Readonly<Record<string, string>> = { UG: 'Uganda', KE: 'Kenya' };
const NOTE = 'These are Maple’s starting points. They are not NCDC or Ministry rules. Below the average Maple recommends repeating. A learner repeats only when the Headteacher approves.';
const CHANGED = 'Your school set these. They are not NCDC or Ministry rules. Below the average Maple recommends repeating. A learner repeats only when the Headteacher approves.';

/** A whole percentage from 0 to 100, or null for anything else. */
export function percentTyped(text: string): number | null {
  const t = text.trim().replace(/%$/, '').trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n <= 100 ? n : null;
}

interface BoxProps {
  readonly school: number;
  readonly s: Structure;
  readonly onClose: () => void;
}

export function PromotionRulesBox({ school, s, onClose }: BoxProps) {
  const stages = s.levels.filter((l) => l.classes.length > 0);
  const [stage, setStage] = useState(stages[0]?.id ?? 0);
  const classes = stages.find((l) => l.id === stage)?.classes ?? [];
  const [picked, setPicked] = useState(0);
  const level = classes.find((c) => c.id === picked) ?? classes[0];
  const rules = usePromotionRules(school, level?.id ?? 0);
  const save = useSaveRules(school);
  const country = COUNTRIES[s.school.country] ?? s.school.country;
  const year = (s.years.find((y) => y.status === 'current') ?? s.years.find((y) => y.id === s.year))?.name ?? '';
  const choose = (
    <View style={st.pair}>
      <View style={st.half}>
        <SelectBox label="Curriculum and stage" value={String(stage)} options={stages.map((l) => ({ key: String(l.id), label: `${country}, ${l.label}` }))} onChange={(k) => setStage(Number(k))} />
      </View>
      <View style={st.half}>
        <SelectBox label="Class" value={String(level?.id ?? '')} options={classes.map((c) => ({ key: String(c.id), label: levelLabel(c.name) }))} onChange={(k) => setPicked(Number(k))} />
      </View>
    </View>
  );
  if (!rules.data || !level) {
    return (
      <Drawer visible title="Promotion rules" onClose={onClose}>
        {choose}
        {rules.isError ? <ErrorText message={rules.error.message} /> : level ? <Loading label="Loading the promotion rules" /> : <Text style={ui.text}>Add a class first.</Text>}
      </Drawer>
    );
  }
  return (
    <RulesForm
      key={`${level.id}-${rules.data.version}`}
      rules={rules.data}
      year={year}
      choose={choose}
      onClose={onClose}
      save={async (body) => {
        await save(level.id, body);
        toast(`Saved for ${levelLabel(level.name)}.`);
      }}
    />
  );
}

interface FormProps {
  readonly rules: Rules;
  readonly year: string;
  readonly choose: ReactNode;
  readonly save: (body: RulesInput) => Promise<void>;
  readonly onClose: () => void;
}

function RulesForm({ rules, year, choose, save, onClose }: FormProps) {
  const [typed, setTyped] = useState<Readonly<Record<TargetKey, string>>>(() => ({
    average: `${rules.average}`, outcomes: `${rules.outcomes}`, compulsory: `${rules.compulsory}`, projects: `${rules.projects}`, assessments: `${rules.assessments}`,
  }));
  const [subjects, setSubjects] = useState<readonly number[] | null>(rules.subject_ids);
  const [listed, setListed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const chosen = subjects ?? rules.subjects.filter((x) => x.core).map((x) => x.subject_id);
  const toggle = (id: number, on: boolean) => setSubjects(on ? [...chosen, id] : chosen.filter((x) => x !== id));
  const send = async () => {
    const numbers = TARGETS.map((t) => ({ ...t, n: percentTyped(typed[t.key]) }));
    const wrong = numbers.find((t) => t.n === null);
    if (wrong) {
      setProblem(`${wrong.label} is a whole percentage from 0 to 100.`);
      return;
    }
    if (chosen.length === 0) {
      setProblem('Choose at least one compulsory subject.');
      return;
    }
    const of = (key: TargetKey) => numbers.find((t) => t.key === key)?.n ?? 0;
    try {
      await save({ average: of('average'), outcomes: of('outcomes'), compulsory: of('compulsory'), projects: of('projects'), assessments: of('assessments'), subject_ids: subjects ? [...subjects] : null });
      setProblem(null);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Not saved. Try again.');
    }
  };
  const footer = rules.can_change ? (
    <View style={st.foot}>
      <Problem says={problem} />
      <PageButton label={year ? `Save rules for ${year}` : 'Save rules'} block onPress={send} />
    </View>
  ) : undefined;
  return (
    <Drawer visible title="Promotion rules" onClose={onClose} footer={footer}>
      {choose}
      <View>
        {TARGETS.map((t) => (
          <View key={t.key} style={st.row}>
            <Text style={[ui.text, ui.grow]}>{t.label}</Text>
            <View style={st.box}>
              <TextInput value={typed[t.key]} onChangeText={(v) => setTyped((was) => ({ ...was, [t.key]: v }))} editable={rules.can_change} accessibilityLabel={`${t.label}, percent`} keyboardType="number-pad" maxLength={4} style={[ui.input, st.number, percentTyped(typed[t.key]) === null && st.wrong]} />
              <Text style={ui.strong}>%</Text>
            </View>
          </View>
        ))}
        <View style={st.row}>
          <Text style={[ui.text, ui.grow]}>Critical skills</Text>
          <Text style={[ui.strong, st.said]}>Shown, or reviewed by a teacher</Text>
        </View>
        <View style={st.row}>
          <Text style={[ui.text, ui.grow]}>Compulsory subjects</Text>
          <View>
            <LinkButton label={`${chosen.length} chosen`} says={`Compulsory subjects: ${chosen.length} chosen`} icon={listed ? 'chevronUp' : 'chevronDown'} expanded={listed} onPress={() => setListed((on) => !on)} />
          </View>
        </View>
        {listed ? rules.subjects.map((x) => <CheckRow key={x.subject_id} label={x.name} checked={chosen.includes(x.subject_id)} onChange={(on) => (rules.can_change ? toggle(x.subject_id, on) : undefined)} />) : null}
        {listed && rules.subjects.length === 0 ? <Text style={ui.quiet}>No subject is taught to this class yet.</Text> : null}
      </View>
      <View style={st.note}>
        <Text style={ui.text}>{rules.version === 0 ? NOTE : CHANGED}</Text>
      </View>
    </Drawer>
  );
}

const st = StyleSheet.create({
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  half: { flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 130 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 56, borderTopWidth: 1, borderTopColor: Maple.border },
  box: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  number: { width: 72, textAlign: 'center', fontWeight: '600' },
  wrong: { borderColor: Maple.errorText },
  said: { flexShrink: 1, textAlign: 'right' },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  foot: { flex: 1, gap: Space.sm },
});
