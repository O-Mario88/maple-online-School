/** "Learner work": the four numbered steps, the step on screen, and the buttons that keep the draft and move on. */
import { Fragment, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { HandInFirst } from '@/features/learner/work/HandInFirst';

import { leftBlank, missingForHandIn, partOneDone, type StepKey, type StepState, stepStates } from './activity-page';
import { TONES, ui } from './page-style';
import { PageButton, PageCard } from './parts';
import type { ActivityPageState } from './useActivityPage';
import { Plan, Reflect, Solve, Understand } from './WorkSteps';

const DOT = 36;
const STEP = 76;

function Stepper({ s }: { s: ActivityPageState }) {
  const keys = s.view.steps.map((st) => st.key);
  const states = stepStates(keys, s.draft.step, s.showing, partOneDone(s.view));
  const reached = keys.indexOf(s.draft.step);
  return (
    <View style={styles.stepper} accessibilityRole="tablist" accessibilityLabel="Steps of your work">
      {s.view.steps.map((step, i) => {
        const state: StepState = states[i];
        const open = s.view.partOneIn || i <= reached;
        return (
          <Fragment key={step.key}>
            {i > 0 ? <View style={[styles.rail, states[i - 1] === 'done' && state !== 'upcoming' && styles.railDone]} /> : null}
            <Tap role="tab" selected={s.showing === step.key} disabled={!open} onPress={() => s.show(step.key)} label={`Step ${i + 1}, ${step.label}${state === 'done' ? ', done' : ''}`} style={styles.step}>
              <View style={[styles.dot, state === 'current' && styles.dotOn, state === 'done' && styles.dotDone]}>
                {state === 'done' ? <Icon name="tick" size={18} color={Maple.white} strokeWidth={3} /> : <Text style={[styles.dotText, state === 'current' && styles.dotTextOn]}>{String(i + 1)}</Text>}
              </View>
              <Text style={[styles.stepText, s.showing === step.key && styles.stepTextOn]}>{step.label}</Text>
            </Tap>
          </Fragment>
        );
      })}
    </View>
  );
}

const BODY: Readonly<Record<StepKey, typeof Understand>> = { understand: Understand, plan: Plan, solve: Solve, reflect: Reflect };

function Buttons({ s }: { s: ActivityPageState }) {
  const steps = s.view.steps;
  const at = steps.findIndex((st) => st.key === s.showing);
  const before = steps[at - 1];
  const after = steps[at + 1];
  const [asking, setAsking] = useState(false);
  const blank = leftBlank(s.draft, steps.map((st) => st.key), s.view.files);
  const missing = missingForHandIn(s.draft, s.view.support, s.view.files);
  if (!s.view.editable) {
    return (
      <View style={ui.between}>
        {before ? <PageButton label={`Back to ${before.label}`} icon="arrowLeft" look="quiet" onPress={() => s.show(before.key)} /> : <View />}
        {after ? <PageButton label={`${after.label}`} forward look="quiet" onPress={() => s.show(after.key)} /> : null}
      </View>
    );
  }
  return (
    <View style={ui.stack}>
      {!after && missing.length > 0 ? <Text style={ui.quiet}>{`Before you submit, add ${missing.join(', ')}.`}</Text> : null}
      {s.error ? (
        <Text style={ui.error} accessibilityLiveRegion="polite">
          {s.error}
        </Text>
      ) : null}
      <View style={ui.between}>
        <View style={ui.wrap}>
          {before ? <PageButton label={`Back to ${before.label}`} icon="arrowLeft" look="quiet" onPress={() => s.moveTo(before.key)} /> : null}
          <PageButton label="Save draft" icon="save" look="quiet" onPress={s.save} />
        </View>
        {after ? <PageButton label={`Continue to ${after.label}`} forward onPress={() => s.moveTo(after.key)} /> : <PageButton label={s.view.partOneIn ? 'Submit again' : s.view.hasPartTwo ? 'Submit Part 1' : 'Submit'} forward disabled={missing.length > 0} onPress={() => setAsking(true)} />}
      </View>
      <HandInFirst
        visible={asking}
        title={`Hand in ${s.view.title}?`}
        says="You can’t change your answers after this."
        blank={blank.length > 0 ? { lead: 'Not answered yet:', names: blank.join(' ') } : null}
        ways={[
          {
            label: 'Hand it in',
            onPress: () => {
              setAsking(false);
              void s.handIn();
            },
          },
          { label: 'Go back to my work', onPress: () => setAsking(false) },
        ]}
        onClose={() => setAsking(false)}
      />
    </View>
  );
}

export function LearnerWork({ s }: { s: ActivityPageState }) {
  const step = s.view.steps.find((st) => st.key === s.showing) ?? s.view.steps[0];
  if (!step) return null;
  const Body = BODY[step.key];
  return (
    <PageCard title="Learner work" icon="squarePen" wide>
      {s.view.status === 'returned' && s.view.editable ? (
        <View style={styles.returned}>
          <Icon name="undo" size={18} color={TONES.warning.fg} />
          <View style={[ui.grow, ui.stackTight]}>
            <Text style={ui.text}>Your teacher returned this for you to improve. Change your work, then submit it again.</Text>
            {s.view.results?.feedback ? <Text style={ui.strong}>{s.view.results.feedback}</Text> : null}
          </View>
        </View>
      ) : s.view.partOneIn ? (
        <View style={styles.handedIn}>
          <Icon name="check" size={18} color={Maple.success} />
          <Text style={[ui.text, ui.grow]}>{s.view.hasPartTwo ? 'Part 1 is submitted. You can read it here; it can no longer be changed.' : 'Your work is submitted. You can read it here; it can no longer be changed.'}</Text>
        </View>
      ) : null}
      <Stepper s={s} />
      <Body s={s} prompt={step.prompt} />
      <Buttons s={s} />
    </PageCard>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', alignSelf: 'center', width: '100%', maxWidth: 760, paddingHorizontal: Space.md, paddingVertical: Space.xs },
  step: { alignItems: 'center', gap: Space.xs, width: STEP },
  rail: { flex: 1, height: 2, marginTop: DOT / 2 - 1, marginHorizontal: -(STEP - DOT) / 2, backgroundColor: Maple.borderStrong },
  railDone: { backgroundColor: Maple.success },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  dotOn: { borderColor: Maple.navy, backgroundColor: Maple.navy },
  dotDone: { borderColor: Maple.success, backgroundColor: Maple.success },
  dotText: { ...TypeScale.label, fontWeight: '700', color: Maple.secondary },
  dotTextOn: { color: Maple.white },
  // Wider than the step it stands under, or the phone apps break "Understand" across two lines.
  stepText: { ...TypeScale.label, color: Maple.secondary, width: STEP + Space.lg, textAlign: 'center' },
  stepTextOn: { fontWeight: '700', color: Maple.navy },
  handedIn: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.successSoft },
  returned: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: TONES.warning.bg },
});
