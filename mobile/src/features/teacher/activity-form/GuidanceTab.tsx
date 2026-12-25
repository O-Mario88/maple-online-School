/** The Guidance tab, to Edwin's mockup: the mode, and the four steps with their prompts, rules and expected responses. */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { CHECKS, STRATEGIES } from '@/features/learner/activity/activity-page';
import { ui } from '@/features/learner/activity/page-style';
import { TextBox } from '@/features/learner/activity/parts';
import { CheckRow } from '@/features/teacher/marking/marking-parts';

import { addPrompt, editPrompt, type Mode, MODES, movePrompt, setMode, stepAside, STEPS, type StepKey, toggled } from './form-page';
import { Fold, FormCard, LineList, Segments, TeacherOnly, TickGrid, Toggle } from './form-parts';
import type { FormState } from './useActivityForm';

function Prompts({ s, step, label = 'Learner prompts' }: { s: FormState; step: StepKey; label?: string }) {
  const { steps } = s.draft.guidance;
  return (
    <LineList
      label={label}
      one="prompt"
      items={steps[step].prompts}
      onAdd={(text) => s.changeGuidance({ steps: addPrompt(steps, step, text) })}
      onEdit={(at, text) => s.changeGuidance({ steps: editPrompt(steps, step, at, text) })}
      onMove={(at, by) => s.changeGuidance({ steps: movePrompt(steps, step, at, by) })}
    />
  );
}

function StepRules({ s, step, photos = true }: { s: FormState; step: StepKey; photos?: boolean }) {
  const { required, photos: allowed } = s.draft.guidance.steps[step];
  return (
    <View style={[ui.wrap, { columnGap: 32 }]}>
      <CheckRow label="Require a response" checked={required} onChange={(on) => s.changeStep(step, { required: on })} />
      {photos ? <CheckRow label="Allow notebook photos" checked={allowed} onChange={(on) => s.changeStep(step, { photos: on })} /> : null}
    </View>
  );
}

const Expected = ({ s, step }: { s: FormState; step: StepKey }) => (
  <TeacherOnly label="Expected response" value={s.draft.guidance.steps[step].expected} onChange={(expected) => s.changeStep(step, { expected })} placeholder="What a good answer shows. Learners never see this." />
);

function PlanStep({ s }: { s: FormState }) {
  const { guidance } = s.draft;
  return (
    <>
      <TickGrid label="Strategies learners can choose" options={STRATEGIES} chosen={guidance.strategies} onToggle={(key) => s.changeGuidance({ strategies: STRATEGIES.map((x) => x.key).filter((k) => toggled<string>(guidance.strategies, key).includes(k)) })} />
      <Text style={ui.quiet}>Untick them all to see whether learners can find a strategy by themselves.</Text>
      <Prompts s={s} step="plan" />
      <StepRules s={s} step="plan" />
      <CheckRow label="Ask learners to explain their strategy" detail="Changing a strategy is recorded and never loses marks." checked={guidance.explainStrategy} onChange={(explainStrategy) => s.changeGuidance({ explainStrategy })} />
      <Expected s={s} step="plan" />
    </>
  );
}

function SolveStep({ s }: { s: FormState }) {
  const { tasks, guidance } = s.draft;
  return (
    <>
      <View style={ui.stack}>
        <Text style={ui.label}>A prompt for each task</Text>
        <Text style={ui.quiet}>Prompt the reasoning, not the answer.</Text>
        {tasks.length === 0 ? <Text style={ui.text}>Add the tasks on Scenario & tasks first.</Text> : null}
        {tasks.map((t, i) => (
          <TextBox key={t.id} label={`${i + 1}. ${t.text}`} value={t.prompt} maxLength={300} placeholder="No prompt" onChangeText={(prompt) => s.change({ tasks: tasks.map((x) => (x.id === t.id ? { ...x, prompt } : x)) })} />
        ))}
      </View>
      <TickGrid single label="Learners check before handing in" options={CHECKS} chosen={guidance.checks} onToggle={(key) => s.changeGuidance({ checks: CHECKS.map((x) => x.key).filter((k) => toggled<string>(guidance.checks, key).includes(k)) })} />
      <StepRules s={s} step="solve" />
      <Expected s={s} step="solve" />
    </>
  );
}

function ReflectStep({ s }: { s: FormState }) {
  const { guidance } = s.draft;
  return (
    <>
      <Prompts s={s} step="reflect" label="Before handing in" />
      <StepRules s={s} step="reflect" photos={false} />
      <TextBox label="After marking" value={guidance.afterMarking} maxLength={300} onChangeText={(afterMarking) => s.changeGuidance({ afterMarking })} />
      <Text style={ui.quiet}>This answer is kept apart from the work the learner handed in.</Text>
      <Expected s={s} step="reflect" />
    </>
  );
}

function StepBody({ s, step }: { s: FormState; step: StepKey }) {
  if (step === 'plan') return <PlanStep s={s} />;
  if (step === 'solve') return <SolveStep s={s} />;
  if (step === 'reflect') return <ReflectStep s={s} />;
  return (
    <>
      <Prompts s={s} step="understand" />
      <StepRules s={s} step="understand" />
      <Expected s={s} step="understand" />
    </>
  );
}

/** `steps` is Back and Continue, which the design keeps inside this card. */
export function GuidanceTab({ s, phone, steps }: { s: FormState; phone: boolean; steps: ReactNode }) {
  const { guidance } = s.draft;
  const mode = MODES.find((m) => m.key === guidance.mode);
  const pick = (key: Mode) => s.changeGuidance(setMode(guidance, key));
  return (
    <FormCard title="Guided problem-solving" icon="compass" aside={<Toggle label="Guided problem-solving" on={guidance.mode !== 'none'} onChange={(on) => pick(on ? 'guided' : 'none')} />}>
      <View style={ui.stackTight}>
        <View style={phone ? ui.stackTight : [ui.between, { flexWrap: 'nowrap' }]}>
          <Text style={ui.strong}>Guidance mode</Text>
          <Segments label="Guidance mode" value={guidance.mode} options={MODES} onChange={pick} wrap={phone} />
        </View>
        <Text style={ui.quiet}>{mode?.says}</Text>
      </View>
      {STEPS.map(({ key, label }, i) => (
        <Fold key={key} number={i + 1} title={label} aside={stepAside(s.draft, key)} open={s.step === key} onPress={() => s.setStep(s.step === key ? null : key)}>
          <StepBody s={s} step={key} />
        </Fold>
      ))}
      {steps}
    </FormCard>
  );
}
