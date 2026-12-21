/**
 * Step 3 of the exam application, Subjects (Edwin's School Connect mockup 08, approved 19 Dec 2026): Academic history
 * and Candidate type, the Core and Elective subject tables, then Selected subjects, the Eligibility check and
 * Continue beside them. The design build draws the sample; the real page passes the learner's application and the
 * controls' actions (LiveExamApply).
 */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Tap } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import type { IconName } from '@/lib/icons';

import { ApplyDesk, ApplyPhone } from './ApplyFrame';
import type { ApplyStep } from './applySteps';
import { type AcademicHistory, canChoose, chooseSubject, clearElectives, type ExamSubject, type SubjectsStepData, type SubjectsSummary, subjectsSummary } from './subjectsStep';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface SubjectsStepLive {
  onContinue?: (subjects: string[]) => Promise<void> | void;
  onSaveHistory?: (history: AcademicHistory) => Promise<void> | void;
  onStep?: (step: ApplyStep) => void;
  /** The furthest step the draft has reached, so the stepper opens the ones before it. */
  reached?: ApplyStep;
  onExams?: () => void;
  continuing?: boolean;
  savingHistory?: boolean;
  error?: string;
  historyError?: string;
}

interface Props {
  page: SubjectsStepData;
  live?: SubjectsStepLive;
}

const TITLE = 'Exam Application · Subjects';
const NONE = '—';
const LEVELS = ['Primary (P.7)', 'Lower Secondary (S.3)', 'Lower Secondary (S.4)', 'Upper Secondary (S.6)'];
const PRACTICAL_NOTE = 'Some subjects have a practical paper. "Available" means your exam centre runs it for this sitting.';
const PRACTICAL_LABEL: Record<ExamSubject['practical'], string> = { '': NONE, available: 'Available', unavailable: 'Not at this centre' };

function practicalIcon(code: string): IconName {
  return code === 'ICT' ? 'screen' : 'flask';
}

function Fact({ label, value, plain }: { label: string; value: string; plain?: boolean }) {
  return (
    <View style={s.fact}>
      <Text style={s.factLabel}>{label}</Text>
      <Text style={[s.factValue, plain && s.factPlain]}>{value || 'Not given yet'}</Text>
    </View>
  );
}

function CardHead({ icon, title, action }: { icon: IconName; title: string; action?: ReactNode }) {
  return (
    <View style={s.cardHead}>
      <Icon name={icon} size={28} color={L.ink} />
      <Text style={[s.cardTitle, s.flex]}>{title}</Text>
      {action}
    </View>
  );
}

function HistorySheet({ value, live, onClose }: { value: AcademicHistory; live?: SubjectsStepLive; onClose: () => void }) {
  const [form, setForm] = useState(value);
  const yearOk = /^(19|20)\d{2}$/.test(form.year.trim()) && Number(form.year) <= new Date().getFullYear();
  const save = async () => {
    await live?.onSaveHistory?.(form);
    onClose();
  };
  return (
    <Sheet visible title="Academic history" onClose={onClose}>
      <Text style={s.fieldLabel}>Last completed level</Text>
      {LEVELS.map((level) => {
        const on = form.level === level;
        return (
          <Tap key={level} role="radio" checked={on} label={level} onPress={() => setForm({ ...form, level })} style={[s.option, on && s.optionOn]} hoverStyle={s.hover}>
            <Text style={[s.flex, s.optionText]}>{level}</Text>
            {on ? <Icon name="check" size={18} color={Maple.blue} /> : null}
          </Tap>
        );
      })}
      <Text style={s.fieldLabel}>Year completed</Text>
      <TextInput style={s.input} value={form.year} onChangeText={(year) => setForm({ ...form, year })} keyboardType="number-pad" maxLength={4} accessibilityLabel="Year completed" />
      <Text style={s.fieldLabel}>Result (overall)</Text>
      <TextInput style={s.input} value={form.result} onChangeText={(result) => setForm({ ...form, result })} maxLength={60} accessibilityLabel="Overall result" />
      {live?.historyError ? <ErrorText message={live.historyError} /> : null}
      <SheetButton primary label={live?.savingHistory ? 'Saving…' : 'Save'} disabled={!form.level || !yearOk || !form.result.trim() || live?.savingHistory} onPress={() => void save().catch(() => undefined)} />
    </Sheet>
  );
}

function Box({ on, some, off }: { on: boolean; some?: boolean; off?: boolean }) {
  return <View style={[s.box, (on || some) && s.boxOn, off && s.boxOff]}>{on || some ? <Icon name={some ? 'minus' : 'tick'} size={16} color={Maple.white} /> : null}</View>;
}

interface TableProps {
  icon: IconName;
  title: string;
  lead: string;
  selected: string;
  ok: boolean;
  last: string;
  phone?: boolean;
  headBox: ReactNode;
  children: ReactNode;
}

function SubjectTable({ icon, title, lead, selected, ok, last, phone, headBox, children }: TableProps) {
  const [note, setNote] = useState(false);
  return (
    <View style={s.card}>
      <View style={[s.tableTop, phone && s.tableTopPhone]}>
        <Icon name={icon} size={28} color={L.ink} />
        <View style={s.flex}>
          <Text style={s.cardTitle}>{title}</Text>
          <Text style={s.body}>{lead}</Text>
        </View>
        <View style={[s.selected, phone && s.selectedPhone]}>
          <Text style={s.selectedText}>
            Selected: <Text style={s.bold}>{selected}</Text>
          </Text>
          <View style={[s.dot, !ok && s.dotWait]}>
            <Icon name={ok ? 'tick' : 'alert'} size={14} color={Maple.white} />
          </View>
        </View>
      </View>
      <View style={s.table}>
        <View style={[s.tr, s.th]}>
          <View style={s.cBox}>{headBox}</View>
          <Text style={[s.thText, s.cName]}>Subject</Text>
          {phone ? null : <Text style={[s.thText, s.cCode]}>Code</Text>}
          <View style={phone ? s.infoPhone : [s.cLab, s.info]}>
            <Text style={s.thText}>{phone ? 'Practical' : 'Practical availability'}</Text>
            <Tap label="About practical availability" selected={note} onPress={() => setNote(!note)} style={s.infoTap} hoverStyle={s.hover}>
              <Icon name="info" size={16} color={L.ink} />
            </Tap>
          </View>
          {phone ? null : <Text style={[s.thText, s.cLast]}>{last}</Text>}
        </View>
        {note ? <Text style={s.note}>{PRACTICAL_NOTE}</Text> : null}
        {children}
      </View>
    </View>
  );
}

function Cells({ subject, last, phone }: { subject: ExamSubject; last: ReactNode; phone?: boolean }) {
  const none = subject.practical === 'unavailable';
  if (phone) {
    return (
      <>
        <View style={s.cName}>
          <Text style={s.td}>{subject.name}</Text>
          <View style={s.phoneMeta}>
            <Text style={s.small}>{subject.code}</Text>
            {last}
          </View>
        </View>
        <Text style={[s.td, none && s.off]}>{PRACTICAL_LABEL[subject.practical]}</Text>
      </>
    );
  }
  return (
    <>
      <Text style={[s.td, s.cName]}>{subject.name}</Text>
      <Text style={[s.td, s.cCode]}>{subject.code}</Text>
      <Text style={[s.td, s.cLab, none && s.off]}>{PRACTICAL_LABEL[subject.practical]}</Text>
      <View style={s.cLast}>{last}</View>
    </>
  );
}

function Required() {
  return (
    <View style={s.required}>
      <Icon name="tick" size={18} color={Maple.successText} />
      <Text style={s.td}>Required</Text>
    </View>
  );
}

function CoreTable({ page, sum, chosen, phone }: { page: SubjectsStepData; sum: SubjectsSummary; chosen: string[]; phone?: boolean }) {
  const all = sum.core.length === page.core.length;
  return (
    <SubjectTable icon="layers" title="Core subjects" lead={page.coreLead} selected={`${sum.core.length} / ${page.core.length}`} ok={all} last="Status" phone={phone} headBox={<Box on={all} />}>
      {page.core.map((x) => (
        <View key={x.code} style={s.tr} accessible accessibilityRole="checkbox" accessibilityState={{ checked: chosen.includes(x.code), disabled: true }} accessibilityLabel={`${x.name}, required`}>
          <View style={s.cBox}>
            <Box on={chosen.includes(x.code)} />
          </View>
          <Cells subject={x} phone={phone} last={<Required />} />
        </View>
      ))}
    </SubjectTable>
  );
}

interface ElectiveProps {
  page: SubjectsStepData;
  sum: SubjectsSummary;
  chosen: string[];
  onChoose: (chosen: string[]) => void;
  phone?: boolean;
}

function ElectiveTable({ page, sum, chosen, onChoose, phone }: ElectiveProps) {
  const n = sum.electives.length;
  const clear = (
    <Tap label="Clear your elective subjects" onPress={() => onChoose(clearElectives(page, chosen))} disabled={!page.editable || n === 0}>
      <Box on={false} some={n > 0} />
    </Tap>
  );
  return (
    <SubjectTable
      icon="sliders"
      title="Elective subjects"
      lead={page.electivesLead}
      selected={`${n} / ${page.maxElectives}`}
      ok={n >= page.minElectives && n <= page.maxElectives}
      last="Category"
      phone={phone}
      headBox={clear}>
      {page.electives.map((x) => {
        const on = chosen.includes(x.code);
        const open = canChoose(page, chosen, x);
        return (
          <Tap key={x.code} role="checkbox" checked={on} label={`${x.name}, ${x.group}`} disabled={!open} onPress={() => onChoose(chooseSubject(page, chosen, x.code))} style={s.tr} hoverStyle={s.hover}>
            <View style={s.cBox}>
              <Box on={on} off={!open && !on} />
            </View>
            <Cells subject={x} phone={phone} last={<Text style={phone ? s.small : s.td}>{x.group || NONE}</Text>} />
          </Tap>
        );
      })}
    </SubjectTable>
  );
}

function Chosen({ title, list }: { title: string; list: ExamSubject[] }) {
  return (
    <>
      <View style={[s.band, s.bandGap]}>
        <Text style={s.bandText}>
          {title} ({list.length})
        </Text>
      </View>
      {list.map((x) => (
        <View key={x.code} style={s.pick}>
          <Icon name="tick" size={18} color={Maple.successText} />
          <Text style={[s.td, s.flex]}>
            {x.name} ({x.code})
          </Text>
          {x.practical ? (
            <>
              <Icon name={practicalIcon(x.code)} size={18} color={L.ink} />
              <View style={s.pill}>
                <Text style={s.pillText}>Practical</Text>
              </View>
            </>
          ) : null}
        </View>
      ))}
    </>
  );
}

function SelectedCard({ sum, page }: { sum: SubjectsSummary; page: SubjectsStepData }) {
  return (
    <View style={[s.card, s.cardPad]}>
      <CardHead icon="doc" title="Selected subjects" />
      <Chosen title="Core subjects" list={sum.core} />
      {page.electives.length > 0 ? <Chosen title="Elective subjects" list={sum.electives} /> : null}
      <View style={[s.band, s.total]}>
        <Text style={s.bandText}>Total subjects</Text>
        <Text style={s.bandText}>{sum.total}</Text>
      </View>
    </View>
  );
}

function EligibilityCard({ sum, page }: { sum: SubjectsSummary; page: SubjectsStepData }) {
  return (
    <View style={[s.card, s.cardPad]}>
      <CardHead icon="shield" title="Eligibility check" />
      <View style={s.rule} />
      {sum.checks.map((c) => (
        <View key={c.text} style={s.check}>
          <Icon name={c.ok ? 'tick' : 'close'} size={18} color={c.ok ? Maple.successText : Maple.errorText} />
          <Text style={[s.body, s.flex, s.checkText]}>{c.text}</Text>
        </View>
      ))}
      <View style={[s.verdict, !sum.eligible && s.verdictNo]} accessibilityLiveRegion="polite">
        <View style={[s.dot, s.dotBig, !sum.eligible && s.dotWait]}>
          <Icon name={sum.eligible ? 'tick' : 'alert'} size={18} color={Maple.white} />
        </View>
        <View style={s.flex}>
          <Text style={[s.verdictTitle, !sum.eligible && s.verdictTitleNo]}>{sum.eligible ? 'Eligible to proceed' : 'Not eligible yet'}</Text>
          <Text style={[s.body, s.checkText]}>{sum.eligible ? `Your subject selection meets all ${page.sitting} requirements.` : sum.reason}</Text>
        </View>
      </View>
    </View>
  );
}

function Facts({ page, phone, onEdit }: { page: SubjectsStepData; phone?: boolean; onEdit: () => void }) {
  const h = page.history;
  const edit = page.editable ? (
    <Tap label="Edit your academic history" onPress={onEdit} style={s.edit} hoverStyle={s.hover}>
      <Text style={s.editText}>{h.level ? 'Edit' : 'Add'}</Text>
    </Tap>
  ) : null;
  return (
    <View style={[s.facts, phone && s.factsPhone]}>
      <View style={[s.card, s.cardPad, !phone && s.flex]}>
        <CardHead icon="cap" title="Academic history" action={edit} />
        <Fact label="Last completed level" value={h.level} />
        <Fact label="Year completed" value={h.year} />
        <Fact label="Result (overall)" value={h.result} />
      </View>
      <View style={[s.card, s.cardPad, !phone && s.flex]}>
        <CardHead icon="person" title="Candidate type" />
        <Fact label="Examination" value={page.examName} plain />
        <Fact label="Year" value={page.year} />
        <Fact label="Candidate type" value={page.candidateType} />
      </View>
    </View>
  );
}

function Body({ page, live, phone }: Props & { phone?: boolean }) {
  const [chosen, setChosen] = useState(page.chosen);
  const [editing, setEditing] = useState(false);
  const sum = subjectsSummary(page, chosen);
  return (
    <>
      <View style={[s.columns, phone && s.columnsPhone]}>
        <View style={phone ? s.stack : [s.main, s.stack]}>
          <Facts page={page} phone={phone} onEdit={() => setEditing(true)} />
          <CoreTable page={page} sum={sum} chosen={chosen} phone={phone} />
          {page.electives.length > 0 ? <ElectiveTable page={page} sum={sum} chosen={chosen} onChoose={setChosen} phone={phone} /> : null}
        </View>
        <View style={phone ? s.stack : [s.side, s.stack]}>
          <SelectedCard page={page} sum={sum} />
          <EligibilityCard page={page} sum={sum} />
          {live?.error ? <ErrorText message={live.error} /> : null}
          <Button label="Continue" icon="arrowRight" size="large" block disabled={page.editable && !sum.eligible} busy={live?.continuing} busyLabel="Saving…" onPress={() => live?.onContinue?.(chosen)} />
        </View>
      </View>
      {editing ? <HistorySheet value={page.history} live={live} onClose={() => setEditing(false)} /> : null}
    </>
  );
}

export function SubjectsStepDesk({ page, live }: Props) {
  return (
    <ApplyDesk step="subjects" title={TITLE} reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body page={page} live={live} />
    </ApplyDesk>
  );
}

export function SubjectsStepPhone({ page, live }: Props) {
  return (
    <ApplyPhone step="subjects" title={TITLE} reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body page={page} live={live} phone />
    </ApplyPhone>
  );
}

const BOX = 24;
const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontWeight: '700' },
  hover: { backgroundColor: Maple.blueSoft },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.lg, marginBottom: Space.lg },
  columnsPhone: { flexDirection: 'column', alignItems: 'stretch' },
  main: { flex: 2, minWidth: 0 },
  side: { flex: 1, minWidth: 300 },
  stack: { gap: Space.md },
  facts: { flexDirection: 'row', gap: Space.md },
  factsPhone: { flexDirection: 'column' },
  card: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel },
  cardPad: { padding: Space.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginBottom: Space.sm },
  cardTitle: { ...TypeScale.sectionTitle, color: L.navy },
  body: { ...TypeScale.body, color: L.body },
  small: { ...TypeScale.meta, color: L.body },
  fact: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border, paddingVertical: Space.xs },
  factLabel: { ...TypeScale.body, color: L.navy },
  factValue: { ...TypeScale.body, fontWeight: '700', color: L.navy, flexShrink: 1, textAlign: 'right' },
  factPlain: { fontWeight: '400' },
  edit: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.control },
  editText: { ...TypeScale.label, fontWeight: '600', color: Maple.blueText },
  tableTop: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.md },
  tableTopPhone: { flexWrap: 'wrap' },
  selected: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  selectedPhone: { width: '100%', justifyContent: 'space-between' },
  selectedText: { ...TypeScale.body, color: L.navy },
  dot: { width: 22, height: 22, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.successText },
  dotBig: { width: 30, height: 30 },
  dotWait: { backgroundColor: Maple.warningText },
  table: { marginHorizontal: Space.sm, marginBottom: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 40, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border },
  th: { backgroundColor: Maple.blueSelected, borderTopWidth: 0 },
  thText: { ...TypeScale.label, fontWeight: '700', color: L.navy },
  td: { ...TypeScale.body, color: L.navy },
  required: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  off: { color: Maple.errorText },
  cBox: { width: 40, alignItems: 'center' },
  cName: { flex: 5, minWidth: 0 },
  cCode: { flex: 2 },
  cLab: { flex: 4 },
  cLast: { flex: 4 },
  info: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  infoPhone: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  infoTap: { padding: Space.xxs, borderRadius: Radii.pill },
  note: { ...TypeScale.meta, color: L.body, paddingHorizontal: Space.md, paddingVertical: Space.xs, backgroundColor: Maple.blueSoft },
  phoneMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  box: { width: BOX, height: BOX, borderRadius: 5, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: L.white, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: L.navy, borderColor: L.navy },
  boxOff: { backgroundColor: Maple.canvas },
  band: { backgroundColor: Maple.blueSoft, borderRadius: Radii.control, paddingHorizontal: Space.sm, paddingVertical: Space.xs, marginBottom: Space.xs },
  bandGap: { marginTop: Space.xs },
  bandText: { ...TypeScale.label, fontWeight: '700', color: L.navy },
  total: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Space.xs, marginBottom: 0 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.xs, paddingBottom: Space.xs },
  pill: { backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.xs, paddingVertical: 2 },
  pillText: { ...TypeScale.meta, fontWeight: '600', color: Maple.successText },
  rule: { height: 1, backgroundColor: Maple.border, marginBottom: Space.sm },
  check: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, paddingBottom: Space.xs },
  checkText: { color: L.navy },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginTop: Space.xs, backgroundColor: Maple.successSoft, borderRadius: Radii.control, padding: Space.sm },
  verdictNo: { backgroundColor: Maple.warningSoft },
  verdictTitle: { ...TypeScale.label, fontWeight: '700', color: Maple.successText },
  verdictTitleNo: { color: Maple.warningText },
  fieldLabel: { ...TypeScale.label, fontWeight: '600', color: L.navy, marginTop: Space.sm, marginBottom: Space.xs },
  input: { ...TypeScale.body, color: L.navy, minHeight: 44, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.sm, marginBottom: Space.xs },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingHorizontal: Space.md, borderRadius: Radii.control },
  optionOn: { backgroundColor: Maple.blueSelected },
  optionText: { ...TypeScale.body, color: L.navy },
});
