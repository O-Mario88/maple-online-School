/**
 * The exam application's frame (Edwin's School Connect mockups 06–10, approved 19 Dec 2026): the crumbs, the page
 * title and the five-step stepper above each step's card, in the light learner frame on wide screens and stacked on
 * phones.
 */
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap, usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L, LightFrame } from '@/features/learner/frame/LightFrame';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { APPLY_STEPS, type ApplyStep } from './applySteps';

const STEP_LABEL: Record<ApplyStep, string> = { centre: 'Centre', candidate: 'Candidate', subjects: 'Subjects', documents: 'Documents', review: 'Review' };
/** The line under each step's name, on the steps whose mockup draws it (09). */
const STEP_DETAIL: Record<ApplyStep, string> = {
  centre: 'Examination centre',
  candidate: 'Personal details',
  subjects: 'Select exam subjects',
  documents: 'Upload and verify files',
  review: 'Check and submit',
};

interface FrameProps {
  step: ApplyStep;
  /** Opens a step the learner has already reached; the design build leaves it out. */
  onStep?: (step: ApplyStep) => void;
  /** Back to National exam registration. */
  onExams?: () => void;
  /** The furthest step the application has reached. */
  reached?: ApplyStep;
  /** The step's own title and line under it, where its mockup names the step; Centre keeps the frame's. */
  title?: string;
  lead?: string;
  /** Draws each step's line under its name. */
  details?: boolean;
  children: ReactNode;
}

const TITLE = 'New Exam Application';

function Crumbs({ onExams, here }: { onExams?: () => void; here: string }) {
  return (
    <View style={s.crumbs}>
      <Icon name="home" size={18} color={L.muted} />
      <Text style={s.crumb}>Home</Text>
      <Icon name="chevronRight" size={16} color={L.muted} />
      {onExams ? (
        <Tap label="Exams" onPress={onExams} hoverStyle={s.crumbHover}>
          <Text style={s.crumbLink}>Exams</Text>
        </Tap>
      ) : (
        <Text style={s.crumb}>Exams</Text>
      )}
      <Icon name="chevronRight" size={16} color={L.muted} />
      <Text style={s.crumbOn}>{here}</Text>
    </View>
  );
}

function Stepper({ step, reached = step, onStep, details, phone }: Pick<FrameProps, 'step' | 'reached' | 'onStep' | 'details'> & { phone?: boolean }) {
  const at = APPLY_STEPS.indexOf(step);
  const furthest = Math.max(APPLY_STEPS.indexOf(reached), at);
  return (
    <View style={[s.stepper, details && s.stepperDetailed, phone && s.stepperPhone]}>
      <View style={s.stepRow} accessibilityRole="list" accessibilityLabel={`Step ${at + 1} of ${APPLY_STEPS.length}`}>
        {APPLY_STEPS.map((key, i) => {
          const on = i === at;
          const done = i < at;
          const open = !!onStep && !on && i <= furthest;
          const body = (
            <View style={[s.step, details && !phone && s.stepDetailed, on && s.stepOn, phone && s.stepPhone]}>
              <View style={[s.num, on && s.numOn, done && s.numDone]}>
                {done ? <Icon name="tick" size={20} color={Maple.white} /> : <Text style={[s.numText, on && s.numTextOn]}>{i + 1}</Text>}
              </View>
              {phone ? null : (
                <View>
                  <Text style={[s.stepText, (on || details) && s.stepTextOn]}>{STEP_LABEL[key]}</Text>
                  {details ? <Text style={s.stepDetail}>{STEP_DETAIL[key]}</Text> : null}
                </View>
              )}
            </View>
          );
          return (
            <View key={key} style={[s.stepCell, i < APPLY_STEPS.length - 1 && s.stepGrow]} accessibilityRole="none">
              {open ? (
                <Tap label={`Step ${i + 1}: ${STEP_LABEL[key]}`} onPress={() => onStep?.(key)} hoverStyle={s.stepHover} style={s.stepTap}>
                  {body}
                </Tap>
              ) : (
                <View accessible accessibilityLabel={`Step ${i + 1}: ${STEP_LABEL[key]}${on ? ', current' : ''}`}>{body}</View>
              )}
              {i < APPLY_STEPS.length - 1 ? <View style={[s.line, phone && s.linePhone]} /> : null}
            </View>
          );
        })}
      </View>
      {phone ? (
        <Text style={s.stepCaption}>
          Step {at + 1} of {APPLY_STEPS.length}: <Text style={s.stepTextOn}>{STEP_LABEL[step]}</Text>
        </Text>
      ) : null}
    </View>
  );
}

function Head({ phone, ...props }: Omit<FrameProps, 'children'> & { phone?: boolean }) {
  const titleType = usePageTitle();
  return (
    <>
      <Crumbs onExams={props.onExams} here={props.title ? STEP_LABEL[props.step] : TITLE} />
      <Text style={[s.title, phone && s.titlePhone, !!props.lead && s.titleTight, titleType]} {...PAGE_TITLE}>
        {props.title ?? TITLE}
      </Text>
      {props.lead ? <Text style={s.lead}>{props.lead}</Text> : null}
      <Stepper step={props.step} reached={props.reached} onStep={props.onStep} details={props.details} phone={phone} />
    </>
  );
}

/** Wide screens: the reference, in the light learner frame. */
export function ApplyDesk({ children, ...props }: FrameProps) {
  return (
    <LightFrame>
      <Head {...props} />
      {children}
    </LightFrame>
  );
}

/** Phones: the same page, stacked. */
export function ApplyPhone({ children, ...props }: FrameProps) {
  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={s.phoneRoot} contentContainerStyle={s.phone}>
      <Head {...props} phone />
      {children}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  phoneRoot: { flex: 1, backgroundColor: L.canvas },
  phone: { padding: Space.md, gap: Space.md },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginBottom: Space.sm },
  crumb: { ...TypeScale.label, color: L.body },
  crumbLink: { ...TypeScale.label, color: Maple.blueText },
  crumbHover: { opacity: 0.8 },
  crumbOn: { ...TypeScale.label, fontWeight: '600', color: L.navy },
  title: { ...TypeScale.displayTitle, color: L.navy, marginBottom: Space.lg },
  titlePhone: { ...TypeScale.pageTitle, marginBottom: 0 },
  titleTight: { marginBottom: Space.xxs },
  lead: { ...TypeScale.lead, color: L.body, marginBottom: Space.lg },
  stepper: {
    backgroundColor: L.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    paddingHorizontal: Space.huge,
    paddingVertical: Space.md,
    marginBottom: Space.lg,
  },
  stepperPhone: { paddingHorizontal: Space.md, marginBottom: 0 },
  stepRow: { flexDirection: 'row', alignItems: 'center' },
  stepPhone: { paddingLeft: 0, paddingRight: 0 },
  linePhone: { marginHorizontal: Space.xs },
  stepCaption: { ...TypeScale.body, color: L.navy, textAlign: 'center', marginTop: Space.xs },
  stepCell: { flexDirection: 'row', alignItems: 'center' },
  stepGrow: { flex: 1 },
  stepTap: { borderRadius: Radii.pill },
  stepHover: { backgroundColor: Maple.blueSoft },
  step: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingVertical: Space.sm, paddingLeft: Space.sm, paddingRight: Space.xl, borderRadius: Radii.pill },
  stepOn: { backgroundColor: Maple.blueSelected },
  num: { width: 40, height: 40, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: L.white },
  numOn: { backgroundColor: L.navy, borderColor: L.navy },
  numDone: { backgroundColor: Maple.successText, borderColor: Maple.successText },
  numText: { ...TypeScale.lead, color: L.navy },
  numTextOn: { color: Maple.white, fontWeight: '600' },
  stepText: { ...TypeScale.lead, color: L.navy },
  stepDetail: { ...TypeScale.meta, color: L.body },
  stepDetailed: { gap: Space.sm, paddingRight: Space.md, borderRadius: Radii.control },
  stepperDetailed: { paddingHorizontal: Space.md },
  stepTextOn: { fontWeight: '700' },
  line: { flex: 1, height: 1, backgroundColor: Maple.borderStrong, marginHorizontal: Space.md },
});
