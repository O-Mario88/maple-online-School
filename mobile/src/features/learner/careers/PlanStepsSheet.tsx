/**
 * Before a saved program's steps go into My Plan: what they are for, the subjects and deadline the program gives, and
 * each step with its day. Only the ticked ones are added. And a step already there, to change or remove.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import { MonthDays } from '@/features/school/kit/DayBox';
import { toast } from '@/lib/toast';
import { todayISO } from '@/lib/today';
import type { Program } from '@/mock/career-compass';

import { BRAND_BLUE, Btn, cs, FitPill, Section, Sheet, shortDate } from './CareerParts';
import { applicationSteps } from './plan-steps';
import { addCareerSteps, type CareerAction, changeAction, removeAction } from './saved';

const MAX_WORDS = 200;

/** A day that opens its month to choose another. */
function Day({ label, value, onChange }: { label: string; value: string; onChange: (day: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.dayBox}>
      <Pressable style={s.day} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${label}: ${value ? shortDate(value) : 'choose a day'}`}>
        <Icon name="calendar" size={15} color={BRAND_BLUE} />
        <Text style={s.dayText}>{value ? shortDate(value) : 'Choose a day'}</Text>
      </Pressable>
      {open ? (
        <MonthDays
          value={value || todayISO()}
          min={todayISO()}
          onChange={(d) => {
            onChange(d);
            setOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}

interface PlanStepsProps {
  program: Program;
  institution: string;
  fit: { status: 'meets' | 'partly' | 'missing'; missing: readonly string[] };
  actions: readonly CareerAction[];
  onView: () => void;
  onClose: () => void;
}

export function PlanStepsSheet({ program, institution, fit, actions, onView, onClose }: PlanStepsProps) {
  const today = todayISO();
  const [steps] = useState(() => applicationSteps(program, actions, today));
  const [on, setOn] = useState<readonly string[]>(() => steps.filter((x) => !x.planned).map((x) => x.key));
  const [days, setDays] = useState<Readonly<Record<string, string>>>(() => Object.fromEntries(steps.map((x) => [x.key, x.due])));
  const [added, setAdded] = useState(0);
  const passed = program.deadline < today;
  const chosen = steps.filter((x) => !x.planned && on.includes(x.key));
  const allPlanned = steps.every((x) => x.planned);
  const undated = chosen.some((x) => !days[x.key]);

  const save = () => {
    if (!chosen.length) return toast('Tick a step to add it');
    if (undated) return toast('Choose a day for each step you ticked');
    setAdded(addCareerSteps(chosen.map((x) => ({ text: x.text, due: days[x.key], source: { kind: 'program', id: program.id } }))));
  };

  if (added) {
    return (
      <Sheet title="Added to My Plan" onClose={onClose}>
        <View style={s.done} accessibilityLiveRegion="polite">
          <Icon name="check" size={20} color={Maple.successText} />
          <Text style={[cs.body, s.flex]}>{`${added === 1 ? 'One step is' : `${added} steps are`} in your plan for ${program.title}. You can change the days there. You have not applied yet: that happens on the institution’s own site.`}</Text>
        </View>
        <View style={s.buttons}>
          <Btn label="View in My Plan" icon="target" onPress={onView} />
          <Btn ghost label="Stay here" onPress={onClose} />
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet title="Add steps to My Plan" onClose={onClose}>
      <Section title="Your goal">
        <Text style={cs.body}>{[program.title, institution].filter(Boolean).join(', ')}</Text>
      </Section>
      <Section title="Subjects it asks for">
        <Text style={cs.body}>{program.essentials.length ? program.essentials.join(', ') : 'The institution names none here. Ask them before you apply.'}</Text>
        {program.essentials.length ? <FitPill fit={fit} /> : null}
      </Section>
      <Section title="The institution’s deadline">
        <Text style={cs.body}>{passed ? `${shortDate(program.deadline)}. It has passed, so choose your own days for the next intake.` : shortDate(program.deadline)}</Text>
      </Section>
      <Section title={allPlanned ? 'Steps in your plan' : 'Steps to add'}>
        {steps.map((x) => {
          const ticked = x.planned || on.includes(x.key);
          return (
            <View key={x.key} style={s.step}>
              <Pressable
                style={s.stepHead}
                disabled={x.planned}
                onPress={() => setOn(ticked ? on.filter((k) => k !== x.key) : [...on, x.key])}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: ticked, disabled: x.planned }}>
                <View style={[s.box, ticked && s.boxOn, x.planned && s.boxPlanned]}>{ticked ? <Icon name="tick" size={13} color={L.white} /> : null}</View>
                <Text style={[cs.body, s.flex]}>{x.label}</Text>
                {x.planned ? <Text style={cs.small}>In My Plan</Text> : null}
              </Pressable>
              {!x.planned && ticked ? (
                <View style={s.under}>
                  <Day label={`Day for: ${x.label}`} value={days[x.key]} onChange={(d) => setDays({ ...days, [x.key]: d })} />
                </View>
              ) : null}
            </View>
          );
        })}
      </Section>
      <View style={s.buttons}>
        {allPlanned ? <Btn label="View in My Plan" icon="target" onPress={onView} /> : <Btn label={chosen.length === 1 ? 'Add 1 step' : `Add ${chosen.length} steps`} icon="plus" onPress={save} />}
        <Btn ghost label={allPlanned ? 'Close' : 'Cancel'} onPress={onClose} />
      </View>
    </Sheet>
  );
}

/** One career step in My Plan: its words and day, to change, or the step to take off. Nothing else is deleted with it. */
export function StepSheet({ step, onClose }: { step: CareerAction; onClose: () => void }) {
  const [text, setText] = useState(step.text);
  const [due, setDue] = useState(step.due);
  const save = () => {
    if (!text.trim()) return toast('Write what the step is');
    changeAction(step.id, { text: text.trim(), due });
    onClose();
  };
  return (
    <Sheet title="Change this step" onClose={onClose}>
      <Section title="What to do">
        <TextInput style={s.input} value={text} onChangeText={setText} maxLength={MAX_WORDS} multiline accessibilityLabel="What to do" />
      </Section>
      <Section title="Do it by">
        <Day label="Do it by" value={due} onChange={setDue} />
      </Section>
      {step.source ? <Text style={cs.note}>Changing or removing this step changes only your plan. What you saved in Career Compass stays.</Text> : null}
      <View style={s.buttons}>
        <Btn label="Save" onPress={save} />
        <Btn
          ghost
          icon="trash"
          label="Remove step"
          onPress={() => {
            removeAction(step.id);
            onClose();
          }}
        />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4 },
  step: { gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: Maple.border },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 28 },
  box: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 1.5, borderColor: Maple.blueLine },
  boxOn: { borderColor: BRAND_BLUE, backgroundColor: BRAND_BLUE },
  boxPlanned: { borderColor: Maple.muted, backgroundColor: Maple.muted },
  dayBox: { gap: 8 },
  under: { paddingLeft: 30 },
  day: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 40, paddingHorizontal: 12, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong },
  dayText: { fontSize: 13.5, color: L.navy },
  done: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: Radii.tile, backgroundColor: Maple.successSoft },
  input: { minHeight: 64, padding: 12, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, fontSize: 14, lineHeight: 20, color: L.navy, textAlignVertical: 'top' },
});
