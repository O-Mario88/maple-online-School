/**
 * Step 2 of the exam application, Candidate (Edwin's School Connect mockup 07, approved 19 Dec 2026): Personal
 * identity and Guardian contact on the left, School history, the guardian consent request and Protected data on the
 * right, then Save draft and Continue. The design build draws the sample; the real page passes the learner's
 * application and the controls' actions (LiveExamApply).
 */
import { createContext, type ReactNode, useContext, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Tap } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import type { IconName } from '@/lib/icons';

import { ApplyDesk, ApplyPhone } from './ApplyFrame';
import type { ApplyStep } from './applySteps';
import { type CandidateForm, type CandidateStepData, CHOICES, checkCandidate, dateLabel, type FormPart, monthLabel } from './candidateStep';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface CandidateStepLive {
  onSave?: (form: CandidateForm) => Promise<void> | void;
  onContinue?: (form: CandidateForm) => Promise<void> | void;
  onAskConsent?: () => Promise<void> | void;
  onStep?: (step: ApplyStep) => void;
  /** The furthest step the draft has reached, so the stepper opens the ones before it. */
  reached?: ApplyStep;
  onExams?: () => void;
  saving?: boolean;
  continuing?: boolean;
  asking?: boolean;
  error?: string;
  consentError?: string;
}

interface Props {
  page: CandidateStepData;
  live?: CandidateStepLive;
}

type Option = { value: string; label: string };

const TITLE = 'Exam application · Candidate details';
const LEAD = "Provide the candidate's information, school history, and guardian consent to proceed with the exam application.";
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The years a date of birth or an enrolment may fall in, newest first. */
const BIRTH_YEARS = 30;
const SCHOOL_YEARS = 15;
const PICK_HEIGHT = 240;

function years(span: number): Option[] {
  const now = new Date().getFullYear();
  return Array.from({ length: span }, (_, i) => String(now - i)).map((y) => ({ value: y, label: y }));
}

function Label({ text, required }: { text: string; required?: boolean }) {
  return (
    <Text style={s.label}>
      {text}
      {required ? <Text style={s.required}> *</Text> : null}
    </Text>
  );
}

interface FieldShellProps {
  label: string;
  required?: boolean;
  missing?: boolean;
  flex?: number;
  children: ReactNode;
}

/** On phones the fields stack, so none of them grows to share a row. */
const Stacked = createContext(false);

function FieldShell({ label, required, missing, flex = 1, children }: FieldShellProps) {
  const stacked = useContext(Stacked);
  return (
    <View style={[s.field, stacked ? s.full : { flex }]}>
      <Label text={label} required={required} />
      {children}
      {missing ? <Text style={s.missing}>{required ? 'Fill this in to continue.' : 'Check this.'}</Text> : null}
    </View>
  );
}

interface InputProps extends Omit<TextInputProps, 'onChange'> {
  icon?: IconName;
  missing?: boolean;
  onChange: (v: string) => void;
}

function Input({ icon, missing, value, onChange, editable, ...rest }: InputProps) {
  return (
    <View style={[s.box, missing && s.boxMissing, editable === false && s.boxOff]}>
      {icon ? <Icon name={icon} size={18} color={L.body} /> : null}
      <TextInput {...rest} value={value} onChangeText={onChange} editable={editable} placeholderTextColor={Maple.muted} style={s.input} />
    </View>
  );
}

interface PickProps {
  label: string;
  value: string;
  shown: string;
  icon?: IconName;
  missing?: boolean;
  disabled?: boolean;
  onOpen: () => void;
}

function Pick({ label, shown, icon, missing, disabled, onOpen }: PickProps) {
  return (
    <Tap label={`${label}: ${shown || 'not chosen'}`} onPress={onOpen} disabled={disabled} style={[s.box, missing && s.boxMissing, disabled && s.boxOff]} hoverStyle={s.hover}>
      {icon ? <Icon name={icon} size={18} color={L.body} /> : null}
      <Text style={[s.input, !shown && s.placeholder]} numberOfLines={1}>
        {shown || 'Choose'}
      </Text>
      <Icon name="chevronDown" size={18} color={L.ink} />
    </Tap>
  );
}

function Column({ title, options, value, onPick }: { title: string; options: Option[]; value: string; onPick: (v: string) => void }) {
  return (
    <View style={s.pickCol}>
      <Text style={s.pickTitle}>{title}</Text>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={s.pickList} nestedScrollEnabled>
        {options.map((o) => (
          <Tap key={o.value} role="radio" checked={o.value === value} label={`${title} ${o.label}`} onPress={() => onPick(o.value)} style={[s.pickItem, o.value === value && s.pickOn]} hoverStyle={s.hover}>
            <Text style={[s.pickText, o.value === value && s.pickTextOn]}>{o.label}</Text>
          </Tap>
        ))}
      </ScrollView>
    </View>
  );
}

type Sheetful =
  | { kind: 'choice'; part: FormPart; key: string; title: string; options: readonly Option[] }
  | { kind: 'birth' }
  | { kind: 'period' };

const MONTH_OPTIONS: Option[] = MONTHS.map((m, i) => ({ value: String(i + 1).padStart(2, '0'), label: m }));
const DAY_OPTIONS: Option[] = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((d) => ({ value: d, label: String(Number(d)) }));

/** Day, month and year of birth, saved as 2011-03-14. */
function BirthSheet({ value, onDone, onClose }: { value: string; onDone: (v: string) => void; onClose: () => void }) {
  const [y0, m0, d0] = value.split('-');
  const [y, setY] = useState(y0 ?? '');
  const [m, setM] = useState(m0 ?? '');
  const [d, setD] = useState(d0 ?? '');
  const whole = y && m && d && !Number.isNaN(new Date(`${y}-${m}-${d}T00:00:00`).getTime()) && new Date(`${y}-${m}-${d}T00:00:00`).getDate() === Number(d);
  return (
    <Sheet visible title="Date of birth" onClose={onClose}>
      <View style={s.pickRow}>
        <Column title="Day" options={DAY_OPTIONS} value={d} onPick={setD} />
        <Column title="Month" options={MONTH_OPTIONS} value={m} onPick={setM} />
        <Column title="Year" options={years(BIRTH_YEARS)} value={y} onPick={setY} />
      </View>
      <SheetButton primary label="Done" disabled={!whole} onPress={() => onDone(`${y}-${m}-${d}`)} />
    </Sheet>
  );
}

/** The months the candidate started and left their current school; no end month is the present. */
function PeriodSheet({ from, to, onDone, onClose }: { from: string; to: string; onDone: (from: string, to: string) => void; onClose: () => void }) {
  const [fy, setFy] = useState(from.split('-')[0] ?? '');
  const [fm, setFm] = useState(from.split('-')[1] ?? '');
  const [ty, setTy] = useState(to ? to.split('-')[0] : 'present');
  const [tm, setTm] = useState(to ? to.split('-')[1] : '');
  const toValue = ty === 'present' ? '' : `${ty}-${tm}`;
  const ready = fy && fm && (ty === 'present' || (tm && toValue >= `${fy}-${fm}`));
  return (
    <Sheet visible title="Enrolment period" onClose={onClose}>
      <Text style={s.pickHead}>From</Text>
      <View style={s.pickRow}>
        <Column title="Month" options={MONTH_OPTIONS} value={fm} onPick={setFm} />
        <Column title="Year" options={years(SCHOOL_YEARS)} value={fy} onPick={setFy} />
      </View>
      <Text style={s.pickHead}>To</Text>
      <View style={s.pickRow}>
        <Column title="Month" options={ty === 'present' ? [] : MONTH_OPTIONS} value={tm} onPick={setTm} />
        <Column title="Year" options={[{ value: 'present', label: 'Present' }, ...years(SCHOOL_YEARS)]} value={ty} onPick={setTy} />
      </View>
      <SheetButton primary label="Done" disabled={!ready} onPress={() => onDone(`${fy}-${fm}`, toValue)} />
    </Sheet>
  );
}

function CardHead({ icon, title, lead }: { icon: IconName; title: string; lead: string }) {
  return (
    <View style={s.cardHead}>
      <Icon name={icon} size={30} color={L.ink} />
      <View style={s.flex}>
        <Text style={s.cardTitle}>{title}</Text>
        <Text style={s.body}>{lead}</Text>
      </View>
    </View>
  );
}

function Consent({ page, live }: Props) {
  const c = page.consent;
  const tone = { good: s.consentGood, waiting: s.consentWaiting, declined: s.consentDeclined, none: s.consentNone }[c.tone];
  const icon: IconName = c.tone === 'good' ? 'check' : c.tone === 'declined' ? 'close' : c.tone === 'waiting' ? 'clock' : 'mail';
  return (
    <View style={[s.card, s.cardPad]}>
      <CardHead icon="doc" title="Guardian consent request" lead="Exam application requires guardian consent." />
      <View style={[s.consent, tone]} accessibilityLiveRegion="polite">
        <View style={[s.consentIcon, c.tone === 'good' && s.consentIconGood]}>
          <Icon name={icon} size={18} color={c.tone === 'good' ? Maple.white : L.navy} />
        </View>
        <View style={s.flex}>
          <Text style={[s.consentTitle, c.tone === 'good' && s.consentTitleGood]}>{c.title}</Text>
          <Text style={s.body}>{c.line}</Text>
        </View>
      </View>
      {live?.consentError ? <ErrorText message={live.consentError} /> : null}
      {c.canAsk ? (
        <View style={s.consentAsk}>
          <Button label={c.tone === 'declined' ? 'Ask again' : 'Ask my guardian'} variant="secondary" icon="send" busy={live?.asking} busyLabel="Asking…" onPress={() => live?.onAskConsent?.()} />
        </View>
      ) : null}
    </View>
  );
}

function Body({ page, live, phone }: Props & { phone?: boolean }) {
  const [form, setForm] = useState(page.form);
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Sheetful | null>(null);
  const off = !page.editable;
  const set = (p: FormPart, key: string, v: string) => {
    setForm((f) => ({ ...f, [p]: { ...f[p], [key]: v } }));
    setMissing((m) => (m.has(`${p}.${key}`) ? new Set([...m].filter((x) => x !== `${p}.${key}`)) : m));
  };
  const miss = (p: FormPart, key: string) => missing.has(`${p}.${key}`);
  const label = (options: readonly Option[], v: string) => options.find((o) => o.value === v)?.label ?? v;
  const choose = (p: FormPart, key: keyof typeof CHOICES, title: string) => setOpen({ kind: 'choice', part: p, key, title, options: CHOICES[key] });
  const row = [s.row, phone && s.rowPhone];
  const go = () => {
    const left = checkCandidate(form);
    setMissing(new Set(left));
    if (left.length === 0) void live?.onContinue?.(form);
  };

  const personal = (
    <View style={[s.card, s.cardPad]}>
      <CardHead icon="person" title="Personal identity" lead="Candidate's official details as they should appear on the exam records." />
      <View style={row}>
        <FieldShell label="Full name" required missing={miss('personal', 'full_name')} flex={2}>
          <Input value={form.personal.full_name} onChange={(v) => set('personal', 'full_name', v)} editable={!off} accessibilityLabel="Full name" autoComplete="name" missing={miss('personal', 'full_name')} />
        </FieldShell>
        <FieldShell label="Date of birth" required missing={miss('personal', 'date_of_birth')}>
          <Pick label="Date of birth" icon="calendar" value={form.personal.date_of_birth} shown={dateLabel(form.personal.date_of_birth)} missing={miss('personal', 'date_of_birth')} disabled={off} onOpen={() => setOpen({ kind: 'birth' })} />
        </FieldShell>
      </View>
      <View style={row}>
        <FieldShell label="Gender" required missing={miss('personal', 'gender')}>
          <Pick label="Gender" value={form.personal.gender} shown={label(CHOICES.gender, form.personal.gender)} missing={miss('personal', 'gender')} disabled={off} onOpen={() => choose('personal', 'gender', 'Gender')} />
        </FieldShell>
        <FieldShell label="Nationality" required missing={miss('personal', 'nationality')}>
          <Pick label="Nationality" value={form.personal.nationality} shown={form.personal.nationality} missing={miss('personal', 'nationality')} disabled={off} onOpen={() => choose('personal', 'nationality', 'Nationality')} />
        </FieldShell>
        <FieldShell label="ID type" required missing={miss('personal', 'id_type')}>
          <Pick label="ID type" value={form.personal.id_type} shown={label(CHOICES.id_type, form.personal.id_type)} missing={miss('personal', 'id_type')} disabled={off} onOpen={() => choose('personal', 'id_type', 'ID type')} />
        </FieldShell>
        <FieldShell label="ID number" required missing={miss('personal', 'id_number')}>
          <Input value={form.personal.id_number} onChange={(v) => set('personal', 'id_number', v)} editable={!off} accessibilityLabel="ID number" autoCapitalize="characters" missing={miss('personal', 'id_number')} />
        </FieldShell>
      </View>
    </View>
  );

  const guardian = (
    <View style={[s.card, s.cardPad]}>
      <CardHead icon="people" title="Guardian contact" lead="Primary guardian for communication and consent." />
      <View style={row}>
        <FieldShell label="Guardian name" required missing={miss('guardian', 'name')}>
          <Input value={form.guardian.name} onChange={(v) => set('guardian', 'name', v)} editable={!off} accessibilityLabel="Guardian name" missing={miss('guardian', 'name')} />
        </FieldShell>
        <FieldShell label="Relationship to candidate" required missing={miss('guardian', 'relationship')}>
          <Pick label="Relationship to candidate" value={form.guardian.relationship} shown={label(CHOICES.relationship, form.guardian.relationship)} missing={miss('guardian', 'relationship')} disabled={off} onOpen={() => choose('guardian', 'relationship', 'Relationship to candidate')} />
        </FieldShell>
      </View>
      <View style={row}>
        <FieldShell label="Phone number" required missing={miss('guardian', 'phone')}>
          <Input icon="phone" value={form.guardian.phone} onChange={(v) => set('guardian', 'phone', v)} editable={!off} accessibilityLabel="Phone number" keyboardType="phone-pad" autoComplete="tel" missing={miss('guardian', 'phone')} />
        </FieldShell>
        <FieldShell label="Email address" required missing={miss('guardian', 'email')}>
          <Input icon="mail" value={form.guardian.email} onChange={(v) => set('guardian', 'email', v)} editable={!off} accessibilityLabel="Email address" keyboardType="email-address" autoCapitalize="none" autoComplete="email" missing={miss('guardian', 'email')} />
        </FieldShell>
      </View>
    </View>
  );

  const period = form.academic.enrolled_from ? `${monthLabel(form.academic.enrolled_from)} – ${monthLabel(form.academic.enrolled_to)}` : '';
  const history = (
    <View style={[s.card, s.cardPad]}>
      <CardHead icon="campus" title="School history" lead="Academic background for eligibility and record verification." />
      <View style={row}>
        <FieldShell label="Current school" required missing={miss('academic', 'current_school')} flex={2}>
          <Input value={form.academic.current_school} onChange={(v) => set('academic', 'current_school', v)} editable={!off} accessibilityLabel="Current school" missing={miss('academic', 'current_school')} />
        </FieldShell>
        <FieldShell label="Year / class" required missing={miss('academic', 'class')}>
          <Pick label="Year or class" value={form.academic.class} shown={form.academic.class} missing={miss('academic', 'class')} disabled={off} onOpen={() => choose('academic', 'class', 'Year / class')} />
        </FieldShell>
      </View>
      <View style={row}>
        <FieldShell label="Enrolment period" required missing={miss('academic', 'enrolled_from')}>
          <Pick label="Enrolment period" icon="calendar" value={period} shown={period} missing={miss('academic', 'enrolled_from')} disabled={off} onOpen={() => setOpen({ kind: 'period' })} />
        </FieldShell>
        <FieldShell label="Previous school (if any)">
          <Input value={form.academic.previous_school} onChange={(v) => set('academic', 'previous_school', v)} editable={!off} accessibilityLabel="Previous school, if any" />
        </FieldShell>
      </View>
    </View>
  );

  const protectedData = (
    <View style={[s.card, s.cardPad]}>
      <CardHead
        icon="shield"
        title="Protected data"
        lead="The information you provide is kept secure, used only for exam registration, verification, and official school records, in line with our data protection policy."
      />
    </View>
  );

  return (
    <Stacked.Provider value={!!phone}>
      <View style={[s.columns, phone && s.columnsPhone]}>
        <View style={[s.side, phone && s.full]}>
          {personal}
          {guardian}
        </View>
        <View style={[s.side, phone && s.full]}>
          {history}
          <Consent page={page} live={live} />
          {protectedData}
        </View>
      </View>
      {missing.size > 0 ? <ErrorText message="Some details are missing or need checking: they're marked in red." /> : null}
      {live?.error ? <ErrorText message={live.error} /> : null}
      <View style={[s.actions, phone && s.actionsPhone]}>
        {page.editable ? <Button label="Save draft" variant="secondary" size="large" block={phone} busy={live?.saving} busyLabel="Saving…" onPress={() => live?.onSave?.(form)} /> : null}
        <Button label="Continue" icon="arrowRight" size="large" block={phone} busy={live?.continuing} busyLabel="Saving…" onPress={page.editable ? go : () => live?.onContinue?.(form)} />
      </View>
      {open?.kind === 'choice' ? (
        <Sheet visible title={open.title} onClose={() => setOpen(null)}>
          {open.options.map((o) => {
            const on = form[open.part][open.key as keyof CandidateForm[FormPart]] === o.value;
            return (
              <Tap
                key={o.value}
                role="radio"
                checked={on}
                label={o.label}
                style={[s.option, on && s.optionOn]}
                hoverStyle={s.hover}
                onPress={() => {
                  set(open.part, open.key, o.value);
                  setOpen(null);
                }}>
                <Text style={[s.flex, s.optionText]}>{o.label}</Text>
                {on ? <Icon name="check" size={18} color={Maple.blue} /> : null}
              </Tap>
            );
          })}
        </Sheet>
      ) : null}
      {open?.kind === 'birth' ? (
        <BirthSheet
          value={form.personal.date_of_birth}
          onClose={() => setOpen(null)}
          onDone={(v) => {
            set('personal', 'date_of_birth', v);
            setOpen(null);
          }}
        />
      ) : null}
      {open?.kind === 'period' ? (
        <PeriodSheet
          from={form.academic.enrolled_from}
          to={form.academic.enrolled_to}
          onClose={() => setOpen(null)}
          onDone={(from, to) => {
            set('academic', 'enrolled_from', from);
            set('academic', 'enrolled_to', to);
            setOpen(null);
          }}
        />
      ) : null}
    </Stacked.Provider>
  );
}

export function CandidateStepDesk({ page, live }: Props) {
  return (
    <ApplyDesk step="candidate" title={TITLE} lead={LEAD} reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body page={page} live={live} />
    </ApplyDesk>
  );
}

export function CandidateStepPhone({ page, live }: Props) {
  return (
    <ApplyPhone step="candidate" title={TITLE} lead={LEAD} reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body page={page} live={live} phone />
    </ApplyPhone>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  full: { width: '100%', flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  hover: { backgroundColor: Maple.blueSoft },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.lg },
  columnsPhone: { flexDirection: 'column', alignItems: 'stretch' },
  side: { flex: 1, gap: Space.lg },
  card: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel },
  cardPad: { padding: Space.lg, gap: Space.md },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  cardTitle: { ...TypeScale.displayCard, color: L.navy },
  body: { ...TypeScale.body, color: L.body },
  row: { flexDirection: 'row', gap: Space.md },
  rowPhone: { flexDirection: 'column', gap: Space.sm },
  field: { minWidth: 0 },
  label: { ...TypeScale.label, fontWeight: '600', color: L.navy, marginBottom: Space.xs },
  required: { color: Maple.errorText },
  missing: { ...TypeScale.meta, color: Maple.errorText, marginTop: Space.xxs },
  box: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Space.sm, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.sm, backgroundColor: L.white },
  boxMissing: { borderColor: Maple.errorText },
  boxOff: { backgroundColor: Maple.canvas },
  input: { ...TypeScale.body, color: L.navy, flex: 1, minWidth: 0, paddingVertical: Space.xs },
  placeholder: { color: Maple.muted },
  consent: { flexDirection: 'row', alignItems: 'center', gap: Space.md, borderRadius: Radii.card, padding: Space.md },
  consentGood: { backgroundColor: Maple.successSoft },
  consentWaiting: { backgroundColor: Maple.blueSoft },
  consentDeclined: { backgroundColor: Maple.errorSoft },
  consentNone: { backgroundColor: Maple.canvas },
  consentIcon: { width: 36, height: 36, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: L.white },
  consentIconGood: { backgroundColor: Maple.successText },
  consentTitle: { ...TypeScale.sectionTitle, color: L.navy },
  consentTitleGood: { color: Maple.successText },
  consentAsk: { alignItems: 'flex-start' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Space.md, marginTop: Space.xl, marginBottom: Space.lg },
  actionsPhone: { flexDirection: 'column-reverse', alignItems: 'stretch' },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderRadius: Radii.control },
  optionOn: { backgroundColor: Maple.blueSelected },
  optionText: { ...TypeScale.body, color: L.navy },
  pickHead: { ...TypeScale.label, fontWeight: '700', color: L.navy, marginTop: Space.xs },
  pickRow: { flexDirection: 'row', gap: Space.sm, marginBottom: Space.md },
  pickCol: { flex: 1 },
  pickTitle: { ...TypeScale.meta, color: L.body, marginBottom: Space.xxs },
  pickList: { height: PICK_HEIGHT, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  pickItem: { paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  pickOn: { backgroundColor: Maple.blueSelected },
  pickText: { ...TypeScale.body, color: L.navy },
  pickTextOn: { fontWeight: '700' },
});
