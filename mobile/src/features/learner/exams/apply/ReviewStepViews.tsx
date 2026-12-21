/**
 * Step 5 of the exam application, Review and submit (Edwin's School Connect mockup 10, approved 19 Dec 2026): what the
 * earlier steps saved, each with its way back, the fees, the learner's declaration, and the reminder that the centre
 * still has to see the original documents. The design build draws the sample; the real page passes the learner's
 * application and the controls' actions (LiveReview).
 */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';
import type { IconName } from '@/lib/icons';

import { ApplyDesk, ApplyPhone } from './ApplyFrame';
import type { ApplyStep } from './applySteps';
import type { DocumentRow } from './documentsStep';
import type { ReviewFact, ReviewStepData } from './reviewStep';

/** What the real page does when a control is pressed; the design build leaves them out. */
export interface ReviewStepLive {
  onSubmit?: () => Promise<void> | void;
  onStep?: (step: ApplyStep) => void;
  /** The furthest step the draft has reached. */
  reached?: ApplyStep;
  onExams?: () => void;
  submitting?: boolean;
  error?: string;
}

interface Props {
  page: ReviewStepData;
  live?: ReviewStepLive;
}

const TITLE = 'Exam Application · Review';
const STEP_NAME: Partial<Record<ApplyStep, string>> = { candidate: 'Candidate', subjects: 'Subjects', documents: 'Documents' };
const DOC_PILL: Record<DocumentRow['state'], string> = { uploaded: 'Uploaded', verified: 'Verified', correction: 'Send again', missing: 'Not uploaded' };

function Tick({ size = 22 }: { size?: number }) {
  return (
    <View style={[s.tick, { width: size, height: size }]}>
      <Icon name="tick" size={size * 0.62} color={Maple.white} />
    </View>
  );
}

function Card({ icon, title, onEdit, children, style }: { icon: IconName; title: string; onEdit?: () => void; children: ReactNode; style?: object }) {
  return (
    <View style={[s.card, style]}>
      <View style={s.head}>
        <Icon name={icon} size={28} color={L.ink} />
        <Text style={[s.cardTitle, s.flex]} accessibilityRole="header">
          {title}
        </Text>
        {onEdit ? <Button label="Edit" icon="edit" variant="secondary" compact onPress={onEdit} accessibilityHint={title} /> : null}
      </View>
      {children}
    </View>
  );
}

function Facts({ facts, strong }: { facts: ReviewFact[]; strong?: boolean }) {
  return facts.map((f) => (
    <View key={f.label} style={s.fact}>
      <Text style={[s.td, s.factLabel]}>{f.label}</Text>
      <View style={s.factValue}>
        <Text style={[s.td, strong && s.bold]}>{f.value}</Text>
        {f.note ? <Text style={s.small}>{f.note}</Text> : null}
      </View>
    </View>
  ));
}

function Documents({ rows, phone }: { rows: DocumentRow[]; phone?: boolean }) {
  return rows.map((row) => {
    const good = row.state === 'uploaded' || row.state === 'verified';
    return (
      <View key={row.key} style={s.line}>
        {good ? <Tick /> : <Icon name="alert" size={22} color={Maple.warningText} />}
        <View style={[s.flex, !phone && s.docText]}>
          <Text style={[s.td, s.bold]}>{row.label}</Text>
          {row.file ? (
            <Text style={s.small}>
              {row.file.name} ({row.file.size})
            </Text>
          ) : null}
        </View>
        <View style={[s.pill, !good && s.pillWarn]}>
          {good ? <Icon name="tick" size={14} color={Maple.successText} /> : null}
          <Text style={[s.pillText, !good && s.pillTextWarn]}>{DOC_PILL[row.state]}</Text>
        </View>
      </View>
    );
  });
}

function Fees({ page }: { page: ReviewStepData }) {
  return (
    <Card icon="receipt" title="Fee Breakdown">
      {page.fees.lines.map((l) => (
        <View key={l.label} style={s.fact}>
          <Text style={[s.td, s.flex]}>{l.label}</Text>
          <Text style={s.td}>{l.amount}</Text>
        </View>
      ))}
      <View style={s.total}>
        <Text style={s.totalText}>Total payable</Text>
        <Text style={s.totalText}>{page.fees.total}</Text>
      </View>
    </Card>
  );
}

function Problems({ page, onStep }: { page: ReviewStepData; onStep?: (step: ApplyStep) => void }) {
  if (!page.editable || page.problems.length === 0) return null;
  return (
    <View style={[s.notice, s.noticeWarn]} accessibilityLiveRegion="polite">
      <Icon name="alert" size={28} color={Maple.warningText} />
      <View style={s.flex}>
        <Text style={[s.noticeTitle, s.warnText]}>Before you can submit</Text>
        {page.problems.map((p) => (
          <View key={p.step} style={s.problem}>
            <Text style={[s.td, s.shrink]}>{p.text}</Text>
            <Tap label={`Open ${STEP_NAME[p.step] ?? ''}`} onPress={() => onStep?.(p.step)} hoverStyle={s.hover}>
              <Text style={s.link}>Open {STEP_NAME[p.step]}</Text>
            </Tap>
          </View>
        ))}
      </View>
    </View>
  );
}

function Body({ page, live, phone }: Props & { phone?: boolean }) {
  const [declared, setDeclared] = useState(!page.editable);
  const edit = (step: ApplyStep) => (page.editable ? () => live?.onStep?.(step) : undefined);
  const ready = declared && page.problems.length === 0;
  const col = phone ? s.stack : [s.col, s.stack];
  return (
    <View style={s.page}>
      <View>
        <Text style={[s.heading, phone && s.headingPhone]} accessibilityRole="header">
          Review & Submit
        </Text>
        <Text style={s.lead}>{page.editable ? 'Confirm the details of your preliminary application before submitting. You can still go back and edit any section.' : 'Your application is with the registration centre. These are the details you sent.'}</Text>
      </View>
      <Problems page={page} onStep={live?.onStep} />
      <View style={[s.columns, phone && s.columnsPhone]}>
        <View style={phone ? s.stack : [s.wide, s.stack]}>
          <View style={[s.pair, phone && s.columnsPhone]}>
            <Card icon="person" title="Candidate Details" onEdit={edit('candidate')} style={phone ? undefined : s.half}>
              <Facts facts={page.candidate} />
            </Card>
            <Card icon="book" title={`Subjects (${page.subjects.length})`} onEdit={edit('subjects')} style={phone ? undefined : s.half}>
              {page.subjects.map((x) => (
                <View key={x.code} style={s.subject}>
                  <View style={s.subjectTick}>
                    <Icon name="tick" size={14} color={Maple.white} />
                  </View>
                  <Text style={[s.td, s.bold, s.code]}>{x.code}</Text>
                  <Text style={[s.td, s.flex]}>{x.name}</Text>
                </View>
              ))}
            </Card>
          </View>
          <View style={[s.pair, phone && s.columnsPhone]}>
            <Card icon="paperclip" title={`Documents (${page.documents.filter((d) => d.file).length})`} onEdit={edit('documents')} style={phone ? undefined : s.half}>
              <Documents rows={page.documents} phone={phone} />
            </Card>
            <Card icon="people" title="Guardian Consent" onEdit={edit('candidate')} style={phone ? undefined : s.half}>
              <Facts facts={page.guardian} />
              <View style={s.fact}>
                <Text style={[s.td, s.factLabel]}>Consent</Text>
                <View style={[s.factValue, s.consent]}>
                  {page.consent.granted ? <Tick /> : <Icon name="clock" size={20} color={Maple.warningText} />}
                  <Text style={[s.td, s.shrink]}>{page.consent.text}</Text>
                </View>
              </View>
            </Card>
          </View>
        </View>
        <View style={col}>
          <Card icon="cap" title="Examination & Centre">
            <Facts facts={page.centre} strong />
          </Card>
          <Fees page={page} />
        </View>
      </View>
      <View style={s.card}>
        <View style={[s.head, s.headPlain]}>
          <Icon name="shield" size={28} color={L.ink} />
          <Text style={s.cardTitle}>Declaration</Text>
        </View>
        <Tap role="checkbox" checked={declared} label="I confirm that the information in this application is true and correct" disabled={!page.editable} onPress={() => setDeclared(!declared)} style={s.declare} hoverStyle={s.hover}>
          <View style={[s.box, declared && s.boxOn]}>{declared ? <Icon name="tick" size={18} color={Maple.white} /> : null}</View>
          <Text style={[s.td, s.flex]}>
            I confirm that the information provided in this application is true and correct to the best of my knowledge. I understand that this is a <Text style={s.bold}>preliminary application</Text> and that my registration will only be
            confirmed after physical verification of my documents at the registration centre ({page.registrationCentre}).
          </Text>
        </Tap>
      </View>
      {live?.error ? <ErrorText message={live.error} /> : null}
      <View style={[s.foot, phone && s.columnsPhone]}>
        <View style={[s.notice, !phone && s.flex]}>
          <Icon name="info" size={30} color={Maple.successText} />
          <View style={s.flex}>
            <Text style={s.noticeTitle}>Physical verification still required</Text>
            <Text style={s.small}>
              This submission completes your <Text style={s.bold}>preliminary application</Text> only. You must report in person to the registration centre ({page.registrationCentre}) with original documents for verification and final confirmation by{' '}
              {page.board}.
            </Text>
          </View>
        </View>
        {page.editable ? <Button label="Submit preliminary application" icon="arrowRight" size="large" block={phone} disabled={!ready} busy={live?.submitting} busyLabel="Submitting…" onPress={() => live?.onSubmit?.()} /> : null}
      </View>
    </View>
  );
}

function lead(page: ReviewStepData): string {
  return `${page.sitting} — Preliminary Examination Registration`;
}

export function ReviewStepDesk({ page, live }: Props) {
  return (
    <ApplyDesk step="review" title={TITLE} lead={lead(page)} reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body page={page} live={live} />
    </ApplyDesk>
  );
}

export function ReviewStepPhone({ page, live }: Props) {
  return (
    <ApplyPhone step="review" title={TITLE} lead={lead(page)} reached={live?.reached} onStep={live?.onStep} onExams={live?.onExams}>
      <Body page={page} live={live} phone />
    </ApplyPhone>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  bold: { fontWeight: '700' },
  hover: { backgroundColor: Maple.blueSoft },
  page: { gap: Space.md, marginBottom: Space.lg },
  heading: { ...TypeScale.displayTitle, color: L.navy },
  headingPhone: { ...TypeScale.pageTitle },
  lead: { ...TypeScale.body, color: L.body },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  columnsPhone: { flexDirection: 'column', alignItems: 'stretch' },
  wide: { flex: 11, minWidth: 0 },
  col: { flex: 5, minWidth: 300 },
  stack: { gap: Space.md },
  pair: { flexDirection: 'row', alignItems: 'stretch', gap: Space.md },
  half: { flex: 1, minWidth: 0 },
  card: { backgroundColor: L.white, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.panel, padding: Space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 36, marginBottom: Space.xs },
  headPlain: { marginBottom: 0 },
  cardTitle: { ...TypeScale.sectionTitle, color: L.navy },
  td: { ...TypeScale.body, color: L.navy },
  small: { ...TypeScale.meta, color: L.body },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 36, borderTopWidth: 1, borderTopColor: Maple.border, paddingVertical: Space.xs },
  factLabel: { flex: 4 },
  factValue: { flex: 6, minWidth: 0 },
  consent: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  subject: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 30, borderTopWidth: 1, borderTopColor: Maple.border, paddingVertical: Space.xxs },
  subjectTick: { width: 28, height: 20, borderRadius: Radii.pill, backgroundColor: Maple.successText, alignItems: 'center', justifyContent: 'center' },
  code: { width: 52 },
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, borderTopWidth: 1, borderTopColor: Maple.border, paddingVertical: Space.xs },
  docText: { paddingRight: Space.xs },
  tick: { borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.successText },
  pill: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, backgroundColor: Maple.successSoft, borderRadius: Radii.control, paddingHorizontal: Space.xs, paddingVertical: Space.xxs },
  pillWarn: { backgroundColor: Maple.warningSoft },
  pillText: { ...TypeScale.meta, fontWeight: '600', color: Maple.successText },
  pillTextWarn: { color: Maple.warningText },
  total: { flexDirection: 'row', justifyContent: 'space-between', gap: Space.sm, marginTop: Space.sm, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  totalText: { ...TypeScale.sectionTitle, color: L.navy },
  declare: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.control },
  box: { width: 26, height: 26, borderRadius: 5, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: L.white, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: L.navy, borderColor: L.navy },
  foot: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  notice: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.successText, backgroundColor: Maple.successSoft },
  noticeWarn: { borderColor: Maple.border, backgroundColor: Maple.warningSoft },
  noticeTitle: { ...TypeScale.body, fontWeight: '700', color: Maple.successText },
  warnText: { color: Maple.warningText },
  problem: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm, marginTop: Space.xxs },
  link: { ...TypeScale.label, fontWeight: '700', color: Maple.blueText },
});
