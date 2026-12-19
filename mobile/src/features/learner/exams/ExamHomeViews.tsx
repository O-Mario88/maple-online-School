/**
 * National exam registration (Edwin's School Connect mockup 01, approved 19 Dec 2026): find an exam centre by
 * country, board, examination and sitting; the learner's application with its board centre number and the venue they
 * sit at; the four steps of the journey; and their saved schools. The design build draws the sample; the real page
 * passes the learner's records and the controls' actions (LiveExamHome).
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { L, LightFrame } from '@/features/learner/frame/LightFrame';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import type { IconName } from '@/lib/icons';
import { PAGE_TITLE } from '@/lib/fonts/type';

import type { ExamHomeApplication, ExamHomeChoice, ExamHomeData, ExamHomeSchool, ExamHomeStep, PillTone, StepKey } from './examHome';

const HERO = require('@/assets/images/exam-registration-hero.jpg') as number;

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface ExamHomeLive {
  onBrowse?: (choice: ExamHomeChoice) => void;
  onContinue?: (application: number) => void;
  onCompare?: (school: ExamHomeSchool) => void;
}

interface Props {
  page: ExamHomeData;
  live?: ExamHomeLive;
}

const STEP_ICON: Record<StepKey, IconName> = { choose: 'pin', apply: 'clipboard', visit: 'ticket', confirm: 'verified' };
const PILL: Record<PillTone, { ground: string; ink: string }> = {
  amber: { ground: Maple.warningSoft, ink: Maple.warningText },
  blue: { ground: Maple.blueSelected, ink: Maple.blueText },
  green: { ground: Maple.successSoft, ink: Maple.successText },
  red: { ground: Maple.errorSoft, ink: Maple.errorText },
  slate: { ground: Maple.border, ink: Maple.secondary },
};

function UgandaFlag() {
  return (
    <View style={s.flag} accessibilityLabel="Uganda flag">
      {[Palette.flagUgBlack, Palette.flagUgYellow, Palette.flagUgRed, Palette.flagUgBlack, Palette.flagUgYellow, Palette.flagUgRed].map((c, i) => (
        <View key={i} style={[s.flagStripe, { backgroundColor: c }]} />
      ))}
      <View style={s.flagDisc} />
    </View>
  );
}

interface SelectProps<T extends string | number> {
  label: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  flag?: boolean;
  phone?: boolean;
}

/** A labelled drop-down: the box shows the choice, a press opens the list. */
function Select<T extends string | number>({ label, value, options, onChange, flag, phone }: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const shown = options.find((o) => o.value === value)?.label ?? 'None open';
  return (
    <View style={[s.field, phone && s.fieldPhone]}>
      <Text style={s.fieldLabel}>{label}</Text>
      <Tap label={`${label}: ${shown}`} onPress={() => setOpen(true)} style={s.select} hoverStyle={s.selectHover} disabled={options.length === 0}>
        <View style={s.selectValue}>
          {flag ? <UgandaFlag /> : null}
          <Text style={s.selectText} numberOfLines={1}>
            {shown}
          </Text>
        </View>
        <Icon name="chevronDown" size={20} color={L.ink} />
      </Tap>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        {options.map((o) => (
          <Tap
            key={String(o.value)}
            role="radio"
            checked={o.value === value}
            label={o.label}
            style={[s.option, o.value === value && s.optionOn]}
            hoverStyle={s.selectHover}
            onPress={() => {
              setOpen(false);
              onChange(o.value);
            }}>
            <Text style={s.optionText}>{o.label}</Text>
            {o.value === value ? <Icon name="check" size={18} color={Maple.blue} /> : null}
          </Tap>
        ))}
      </Sheet>
    </View>
  );
}

/** The four drop-downs: each narrows the next, and the sitting resets to the first open year of the examination. */
function Finder({ page, live, phone }: Props & { phone?: boolean }) {
  const [choice, setChoice] = useState<ExamHomeChoice>(page.choice);
  const boards = [...new Set(page.exams.filter((e) => e.country === choice.country).map((e) => e.board))];
  const exams = page.exams.filter((e) => e.country === choice.country && e.board === choice.board);
  const years = page.yearsFor(choice.exam);
  const pickExam = (exam: string) => setChoice({ ...choice, exam, year: page.yearsFor(exam)[0] });
  const pickBoard = (board: string) => {
    const first = page.exams.find((e) => e.country === choice.country && e.board === board);
    setChoice({ ...choice, board, exam: first?.code ?? '', year: first?.years[0] });
  };
  const pickCountry = (country: string) => {
    const first = page.exams.find((e) => e.country === country);
    setChoice({ country, board: first?.board ?? '', exam: first?.code ?? '', year: first?.years[0] });
  };
  return (
    <View style={[s.card, s.finder, phone && s.finderPhone]}>
      <Select label="Country" value={choice.country} options={page.countries.map((c) => ({ value: c, label: c }))} onChange={pickCountry} flag={choice.country === 'Uganda'} phone={phone} />
      <Select label="Board" value={choice.board} options={boards.map((b) => ({ value: b, label: b }))} onChange={pickBoard} phone={phone} />
      <Select label="Exam" value={choice.exam} options={exams.map((e) => ({ value: e.code, label: e.code }))} onChange={pickExam} phone={phone} />
      <Select label="Sitting" value={choice.year} options={years.map((y) => ({ value: y, label: String(y) }))} onChange={(year) => setChoice({ ...choice, year })} phone={phone} />
      <View style={[s.browse, phone && s.browsePhone]}>
        <Button label="Browse centres" icon="pin" size="large" block={phone} disabled={!choice.exam || !choice.year} onPress={() => live?.onBrowse?.(choice)} />
      </View>
    </View>
  );
}

function Tile({ icon }: { icon: IconName }) {
  return (
    <View style={s.tile}>
      <Icon name={icon} size={26} color={Maple.blue} />
    </View>
  );
}

function MyApplication({ app, live, phone }: { app: ExamHomeApplication; live?: ExamHomeLive; phone?: boolean }) {
  const pill = PILL[app.tone];
  return (
    <View style={[s.card, s.app]}>
      <View style={s.cardHead}>
        <Icon name="doc" size={26} color={L.ink} />
        <Text style={s.cardTitle}>My application</Text>
        <View style={[s.pill, { backgroundColor: pill.ground }]}>
          <View style={[s.pillDot, { backgroundColor: pill.ink }]} />
          <Text style={[s.pillText, { color: pill.ink }]}>{app.status}</Text>
        </View>
      </View>
      <View style={[s.appRow, phone && s.stack]}>
        <View style={[s.appPart, phone && s.appPartPhone]}>
          <Tile icon="building" />
          <View style={s.flex}>
            <Text style={s.appName}>{app.school}</Text>
            {app.centre ? <Text style={s.appMeta}>{app.centre}</Text> : null}
          </View>
        </View>
        {phone ? null : <View style={s.rule} />}
        <View style={[s.appPart, phone && s.appPartPhone]}>
          <Tile icon="pin" />
          <View style={s.flex}>
            <Text style={s.appSmall}>Exam sitting centre</Text>
            <Text style={s.appVenue}>{app.sitting || 'Not chosen yet'}</Text>
            {app.hall ? <Text style={s.appSmall}>{app.hall}</Text> : null}
          </View>
        </View>
        {phone ? null : <View style={s.rule} />}
        <View style={[s.appAction, phone && s.appActionPhone]}>
          <Button label={`${app.action} →`} size="large" block={phone} onPress={() => live?.onContinue?.(app.id)} />
        </View>
      </View>
    </View>
  );
}

function Steps({ steps, phone }: { steps: readonly ExamHomeStep[]; phone?: boolean }) {
  return (
    <View style={[s.card, s.steps, phone && s.stepsPhone]} accessibilityRole="list" accessibilityLabel="Your registration steps">
      {steps.map((step, i) => (
        <View key={step.key} style={[s.step, phone && s.stepPhone]}>
          <View style={[s.stepIcon, step.state === 'current' && s.stepIconOn, step.state === 'done' && s.stepIconDone]}>
            <Icon name={step.state === 'done' ? 'check' : STEP_ICON[step.key]} size={22} color={step.state === 'done' ? Maple.successText : Maple.blue} />
          </View>
          <Text style={[s.stepText, step.state === 'current' && s.stepTextOn]} accessibilityLabel={`${step.label}, ${step.state === 'done' ? 'done' : step.state === 'current' ? 'current step' : 'to come'}`}>
            {step.label}
          </Text>
          {!phone && i < steps.length - 1 ? <View style={s.stepLine} /> : null}
        </View>
      ))}
    </View>
  );
}

function SavedCard({ school, live, phone }: { school: ExamHomeSchool; live?: ExamHomeLive; phone?: boolean }) {
  return (
    <View style={[s.saved, phone && s.savedPhone]}>
      <View style={s.savedPhoto}>
        {school.photo ? <Image source={school.photo} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`${school.name} campus`} /> : <Icon name="building" size={36} color={Maple.blueLine} />}
      </View>
      <View style={s.savedBody}>
        <Text style={s.savedName} numberOfLines={2}>
          {school.name}
        </Text>
        <View style={s.savedLine}>
          <Icon name="pin" size={16} color={L.muted} />
          <Text style={s.savedMeta}>{school.place}</Text>
        </View>
        {school.centre ? (
          <View style={s.savedLine}>
            <Icon name="cap" size={16} color={L.muted} />
            <Text style={s.savedMeta}>{school.centre}</Text>
          </View>
        ) : null}
        <View style={s.savedAction}>
          <Button label="Compare" icon="balance" variant="secondary" compact onPress={() => live?.onCompare?.(school)} />
        </View>
      </View>
    </View>
  );
}

function Saved({ page, live, phone }: Props & { phone?: boolean }) {
  return (
    <View style={[s.card, s.savedCard]}>
      <View style={s.cardHead}>
        <Icon name="bookmark" size={26} color={L.ink} />
        <Text style={s.cardTitle}>Saved schools</Text>
      </View>
      {page.saved.length === 0 ? (
        <Text style={s.empty}>Schools you save while you look for a centre appear here.</Text>
      ) : (
        <View style={[s.savedRow, phone && s.stack]}>
          {page.saved.map((school) => (
            <SavedCard key={school.id} school={school} live={live} phone={phone} />
          ))}
        </View>
      )}
    </View>
  );
}

function Hero({ phone }: { phone?: boolean }) {
  return (
    <View style={[s.hero, phone && s.heroPhone]}>
      <LinearGradient colors={[Maple.surface, Maple.blueSoft]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[s.heroPhoto, phone && s.heroPhotoPhone]} pointerEvents="none">
        <Image decorative source={HERO} style={StyleSheet.absoluteFill} contentFit="cover" />
        <LinearGradient colors={[Maple.blueSoft, Overlay.tintEEF2F7A0]} start={{ x: 0, y: 0.5 }} end={{ x: 0.35, y: 0.5 }} style={StyleSheet.absoluteFill} />
      </View>
      <View style={[s.heroText, phone && s.heroTextPhone]}>
        <Text style={[s.heroTitle, phone && s.heroTitlePhone]}>Find your exam centre</Text>
        <Text style={[s.heroSub, phone && s.heroSubPhone]}>Apply through a school, then complete verification in person.</Text>
      </View>
    </View>
  );
}

function Head({ phone }: { phone?: boolean }) {
  return (
    <>
      <View style={s.crumbs}>
        <Text style={s.crumb}>Personal learning</Text>
        <Text style={s.crumbSep}>/</Text>
        <Text style={s.crumbOn}>Examinations</Text>
      </View>
      <View style={s.head}>
        <Icon name="clipboard" size={phone ? 28 : 36} color={L.ink} />
        <Text style={[s.title, phone && s.titlePhone]} {...PAGE_TITLE}>
          National exam registration
        </Text>
      </View>
    </>
  );
}

function Body({ page, live, phone }: Props & { phone?: boolean }) {
  return (
    <>
      <Head phone={phone} />
      <Hero phone={phone} />
      <Finder page={page} live={live} phone={phone} />
      {page.application ? <MyApplication app={page.application} live={live} phone={phone} /> : null}
      <Steps steps={page.steps} phone={phone} />
      <Saved page={page} live={live} phone={phone} />
    </>
  );
}

/** Wide screens: the reference, in the light learner frame. */
export function ExamHomeDesk({ page, live }: Props) {
  return (
    <LightFrame>
      <Body page={page} live={live} />
    </LightFrame>
  );
}

/** Phones: the same page, stacked. */
export function ExamHomePhone({ page, live }: Props) {
  return (
    <ScrollView style={s.phoneRoot} contentContainerStyle={s.phone}>
      <Body page={page} live={live} phone />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  phoneRoot: { flex: 1, backgroundColor: L.canvas },
  phone: { padding: Space.md, gap: Space.md },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginBottom: Space.xs },
  crumb: { ...TypeScale.label, color: Maple.blueText },
  crumbSep: { ...TypeScale.label, color: L.muted },
  crumbOn: { ...TypeScale.label, fontWeight: '600', color: L.navy },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.md, marginBottom: Space.lg },
  title: { ...TypeScale.displayTitle, color: L.navy },
  titlePhone: { ...TypeScale.pageTitle },
  card: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, marginBottom: Space.lg },
  hero: { height: 188, borderRadius: Radii.panel, overflow: 'hidden', marginBottom: Space.lg, borderWidth: 1, borderColor: Maple.border, justifyContent: 'center' },
  heroPhone: { height: 260, justifyContent: 'flex-start', marginBottom: 0 },
  heroPhoto: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '58%' },
  heroPhotoPhone: { top: 110, width: '100%' },
  heroText: { paddingHorizontal: Space.huge, maxWidth: 680 },
  heroTextPhone: { padding: Space.lg, maxWidth: undefined },
  heroTitle: { ...TypeScale.displayTitle, color: L.navy },
  heroTitlePhone: { ...TypeScale.pageTitle },
  heroSub: { ...TypeScale.lead, color: L.body, marginTop: Space.xxs },
  heroSubPhone: { ...TypeScale.body },
  finder: { flexDirection: 'row', alignItems: 'flex-end', gap: Space.xl, paddingHorizontal: Space.xl, paddingTop: Space.md, paddingBottom: Space.lg },
  finderPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.md, marginBottom: 0 },
  field: { flex: 1 },
  fieldPhone: { flex: undefined },
  fieldLabel: { ...TypeScale.label, color: L.body, marginBottom: Space.xs },
  select: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.md, backgroundColor: L.white },
  selectHover: { backgroundColor: Maple.blueSoft },
  selectValue: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flex: 1 },
  selectText: { ...TypeScale.lead, color: L.navy },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Space.md, borderRadius: Radii.control },
  optionOn: { backgroundColor: Maple.blueSelected },
  optionText: { ...TypeScale.body, color: L.navy },
  browse: { width: 236 },
  browsePhone: { width: undefined },
  flag: { width: 32, height: 22, borderRadius: Radii.control / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  flagStripe: { alignSelf: 'stretch', flex: 1 },
  flagDisc: { position: 'absolute', width: 10, height: 10, borderRadius: Radii.pill, backgroundColor: Maple.white },
  app: { paddingHorizontal: Space.xl, paddingVertical: Space.lg },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  cardTitle: { ...TypeScale.sectionTitle, fontSize: TypeScale.displayCard.fontSize, lineHeight: TypeScale.displayCard.lineHeight, color: L.navy },
  pill: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.pill },
  pillDot: { width: 8, height: 8, borderRadius: Radii.pill },
  pillText: { ...TypeScale.label, fontWeight: '600' },
  appRow: { flexDirection: 'row', alignItems: 'center', marginTop: Space.md, gap: Space.xl },
  appPart: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.lg, paddingLeft: Space.xl },
  appPartPhone: { flex: undefined, paddingLeft: 0 },
  appAction: { width: 260 },
  appActionPhone: { width: undefined },
  rule: { width: 1, alignSelf: 'stretch', backgroundColor: Maple.border },
  tile: { width: 60, height: 60, borderRadius: Radii.card, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  appName: { ...TypeScale.sectionTitle, color: L.navy },
  appVenue: { ...TypeScale.sectionTitle, color: L.navy },
  appMeta: { ...TypeScale.lead, color: L.body },
  appSmall: { ...TypeScale.body, color: L.body },
  steps: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Space.huge, paddingVertical: Space.sm },
  stepsPhone: { flexDirection: 'column', alignItems: 'stretch', paddingHorizontal: Space.lg, gap: Space.sm },
  step: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  stepPhone: { flex: undefined },
  stepIcon: { width: 52, height: 52, borderRadius: Radii.pill, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  stepIconOn: { backgroundColor: Maple.blueSelected },
  stepIconDone: { backgroundColor: Maple.successSoft },
  stepText: { ...TypeScale.lead, color: L.navy },
  stepTextOn: { fontWeight: '700' },
  stepLine: { flex: 1, height: 1, backgroundColor: Maple.borderStrong, marginHorizontal: Space.md },
  savedCard: { paddingHorizontal: Space.md, paddingTop: Space.lg, paddingBottom: Space.md },
  savedRow: { flexDirection: 'row', gap: Space.md, marginTop: Space.md },
  saved: { flex: 1, flexDirection: 'row', gap: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, padding: Space.xs },
  savedPhone: { flex: undefined },
  savedPhoto: { width: 198, height: 126, borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  savedBody: { flex: 1, paddingTop: Space.xxs },
  savedName: { ...TypeScale.sectionTitle, color: L.navy, marginBottom: Space.xxs },
  savedLine: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginTop: Space.xxs },
  savedMeta: { ...TypeScale.bodySecondary, color: L.body, flexShrink: 1 },
  savedAction: { marginTop: Space.sm, alignItems: 'center' },
  empty: { ...TypeScale.body, color: L.muted, marginTop: Space.md, paddingHorizontal: Space.sm },
});
