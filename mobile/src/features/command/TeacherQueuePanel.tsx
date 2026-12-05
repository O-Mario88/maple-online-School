/**
 * The applicant panel of the Teacher Verification Queue, drawn like the design's: who applied, where their
 * application stands, its steps, answers and documents in tabs, and the decision. Approving verifies the
 * teacher; declining needs a reason, which the teacher sees in their inbox and on their application.
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ErrorText, Loading } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { CheckDot, CountTabs, DetailRow, Flag, Initials, PhotoDot, PrimaryBtn } from '@/features/command/kit/CmdParts';
import { type ReasonAsk, ReasonModal } from '@/features/command/kit/ReasonModal';
import { Card, Pill } from '@/features/portal/PortalParts';
import { API_URL } from '@/lib/api/client';

import {
  type Answers,
  type Application,
  type ApplicationDocument,
  applicationFromApi,
  countryName,
  CURRICULA,
  DEGREES,
  EXPERIENCE,
  GENDERS,
  LANGUAGES,
  LEVELS,
  labelOf,
  labelsOf,
  MODES,
  OCCUPATIONS,
  STEPS,
  stepDone,
} from '../public/for-teachers/apply/application';
import { DocumentRows } from '../public/for-teachers/apply/FormParts';
import { useApplicationDetail, useApproveApplication, useDeclineApplication } from './teacher-applications-api';
import { dayOf, STATUS_PILL, type Summary, timeOf } from './teacher-queue';

const TABS = ['Overview', 'Documents', 'Qualifications', 'Subjects', 'History'] as const;
type Tab = (typeof TABS)[number];
const REASON_LIMIT = 500;
const PHOTO = Space.huge + Space.md;
const CHECK_DOT = Space.md + 1;
const DOCUMENT_GROUPS: readonly { kind: ApplicationDocument['kind']; title: string }[] = [
  { kind: 'government_id', title: 'Government ID' },
  { kind: 'academic', title: 'Academic certificates' },
  { kind: 'teaching_license', title: 'Teaching license' },
  { kind: 'other', title: 'Other certificates' },
];

const or = (s: string) => (s.trim() ? s : '—');
export const photoLink = (url: string | null | undefined) => (url ? `${API_URL}${url}` : null);

function Section({ title }: { title: string }) {
  return (
    <Text style={s.section} accessibilityRole="header">
      {title}
    </Text>
  );
}

function Details({ rows }: { rows: readonly { label: string; value: string }[] }) {
  return (
    <View style={s.details}>
      {rows.map((r) => (
        <DetailRow key={r.label} label={r.label} value={r.value} />
      ))}
    </View>
  );
}

function Overview({ app, photo }: { app: Application; photo: boolean }) {
  const a = app.answers;
  return (
    <>
      <Section title="Application Checklist" />
      {STEPS.filter((st) => st.key !== 'review').map((st) => {
        const done = stepDone(st.key, a, app.documents, photo);
        return (
          <View key={st.key} style={s.check}>
            <CheckDot state={done ? 'ok' : 'warn'} size={CHECK_DOT} />
            <Text style={[s.checkLabel, s.grow]}>{st.title}</Text>
            <Pill label={done ? 'Complete' : 'Incomplete'} tone={done ? 'green' : 'orange'} size={TypeScale.meta.fontSize - 1} />
          </View>
        );
      })}
      <Section title="About" />
      <Text style={s.body}>{or(a.bio)}</Text>
      <Details
        rows={[
          { label: 'Email', value: app.email },
          { label: 'Phone', value: a.phone ? `${a.dial_code} ${a.phone}` : '—' },
          { label: 'City or town', value: or(a.city) },
          { label: 'Date of birth', value: or(a.birth_date) },
          { label: 'Gender', value: a.gender ? labelOf(GENDERS, a.gender) : '—' },
        ]}
      />
      <Section title="Submitted Documents" />
      {app.documents.length ? <DocumentRows docs={app.documents} /> : <Text style={s.body}>No documents uploaded.</Text>}
    </>
  );
}

function Documents({ app }: { app: Application }) {
  return (
    <>
      {DOCUMENT_GROUPS.map((g) => {
        const docs = app.documents.filter((d) => d.kind === g.kind);
        return (
          <View key={g.kind} style={s.group}>
            <Section title={g.title} />
            {docs.length ? <DocumentRows docs={docs} /> : <Text style={s.body}>None uploaded.</Text>}
          </View>
        );
      })}
    </>
  );
}

function Qualifications({ a }: { a: Answers }) {
  return (
    <Details
      rows={[
        { label: 'Education', value: or(a.education.map((e) => `${labelOf(DEGREES, e.level)}: ${e.title}, ${e.institution} (${e.year || '—'})`).join('\n')) },
        { label: 'Certificates', value: or(a.certificates.map((c) => (c.year ? `${c.name} (${c.year})` : c.name)).join('\n')) },
        { label: 'Taught at', value: or(a.work.map((w) => `${w.role}, ${w.institution} (${w.from}–${w.to || 'now'})`).join('\n')) },
        { label: 'Experience', value: a.experience ? labelOf(EXPERIENCE, a.experience) : '—' },
        { label: 'Occupation', value: a.occupation ? labelOf(OCCUPATIONS, a.occupation) : '—' },
      ]}
    />
  );
}

function Subjects({ a }: { a: Answers }) {
  const languages = [labelsOf(LANGUAGES, a.languages.filter((l) => l !== 'other')), a.other_language].filter(Boolean).join(', ');
  return (
    <Details
      rows={[
        { label: 'Subjects', value: or(a.subjects.join(', ')) },
        { label: 'Curricula', value: or(labelsOf(CURRICULA, a.curricula)) },
        { label: 'Levels', value: or(labelsOf(LEVELS, a.levels)) },
        { label: 'Teaching modes', value: or(labelsOf(MODES, a.modes)) },
        { label: 'Languages', value: or(languages) },
      ]}
    />
  );
}

function History({ app, decidedAt }: { app: Application; decidedAt: string | null }) {
  const lines = [
    app.submittedAt ? `Sent to Maple on ${dayOf(app.submittedAt)} at ${timeOf(app.submittedAt)}.` : 'Not sent yet.',
    app.status === 'approved' && decidedAt ? `Approved on ${dayOf(decidedAt)} at ${timeOf(decidedAt)}.` : '',
    app.status === 'declined' && decidedAt ? `Declined on ${dayOf(decidedAt)} at ${timeOf(decidedAt)}: “${app.declineReason}”` : '',
  ].filter(Boolean);
  return (
    <View style={s.details}>
      {lines.map((l) => (
        <Text key={l} style={s.body}>
          {l}
        </Text>
      ))}
    </View>
  );
}

/** Approve or decline a waiting application; a decided one says what was decided. */
function Decision({ user, app, decidedAt }: { user: number; app: Application; decidedAt: string | null }) {
  const approve = useApproveApplication();
  const decline = useDeclineApplication();
  const [ask, setAsk] = useState<ReasonAsk | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const first = app.fullName.split(' ')[0];
  const settle = (r: { status: string; error?: Error }) => setProblem(r.status === 'failed' && r.error ? r.error.message : null);
  if (app.status === 'approved') return <Text style={s.decided}>{`Approved on ${dayOf(decidedAt)}. ${first} is a verified teacher on Maple.`}</Text>;
  if (app.status === 'declined') return <Text style={s.decided}>{`Declined on ${dayOf(decidedAt)}. ${first} was told: “${app.declineReason}”`}</Text>;
  if (app.status !== 'submitted') return null;
  const askReason = () =>
    setAsk({
      title: 'Decline this application',
      body: `Tell ${first} what to change. They see your reason in their Maple inbox and on their application, and can submit it again.`,
      confirm: 'Decline Application',
      tone: 'red',
      placeholder: 'For example: your ID copy is not readable. Please upload a clearer one.',
      maxLength: REASON_LIMIT,
      hint: `At least 5 characters. ${first} will read it.`,
      onConfirm: (reason) => void decline.submit({ user, reason }).then(settle),
    });
  return (
    <>
      <View style={s.decide}>
        <PrimaryBtn label={approve.busy ? 'Approving…' : 'Approve & Verify'} tone="green" onPress={() => void approve.submit(user).then(settle)} style={s.approve} />
        <PrimaryBtn label={decline.busy ? 'Declining…' : 'Decline'} tone="red" onPress={askReason} style={s.grow} />
      </View>
      <ErrorText message={problem} />
      <ReasonModal ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}

export function ApplicantPanel({ row, phone = false }: { row: Summary; phone?: boolean }) {
  const detail = useApplicationDetail(row.user);
  const [tab, setTab] = useState<Tab>('Overview');
  if (detail.isError) {
    return (
      <Card style={s.panel}>
        <ErrorText message="Could not load that application." />
      </Card>
    );
  }
  if (!detail.data) {
    return (
      <Card style={s.panel}>
        <Loading label="Loading the application" />
      </Card>
    );
  }
  const app = applicationFromApi(detail.data, API_URL);
  const photo = photoLink(detail.data.photo_url);
  const pill = STATUS_PILL[app.status];
  return (
    <Card style={[s.panel, phone && s.panelPhone]}>
      <View style={s.head}>
        {photo ? <PhotoDot source={photo} size={PHOTO} /> : <Initials name={app.fullName} size={PHOTO} />}
        <View style={s.grow}>
          <Text style={s.name} accessibilityRole="header">
            {app.fullName}
          </Text>
          <View style={s.pillRow}>
            <Pill label={pill.label} tone={pill.tone} size={TypeScale.meta.fontSize - 1} />
          </View>
          <View style={s.where}>
            {app.answers.country ? <Flag code={app.answers.country} size={Space.sm + 1} /> : null}
            <Text style={s.meta}>{[app.answers.country ? countryName(app.answers.country) : '', app.submittedAt ? `Applied ${dayOf(app.submittedAt)}` : ''].filter(Boolean).join('  •  ')}</Text>
          </View>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <CountTabs tabs={TABS.map((label) => ({ label }))} active={tab} onChange={(l) => setTab(l as Tab)} size={TypeScale.meta.fontSize - 1.5} dense style={s.noWrap} />
      </ScrollView>
      {tab === 'Overview' ? <Overview app={app} photo={photo !== null} /> : null}
      {tab === 'Documents' ? <Documents app={app} /> : null}
      {tab === 'Qualifications' ? <Qualifications a={app.answers} /> : null}
      {tab === 'Subjects' ? <Subjects a={app.answers} /> : null}
      {tab === 'History' ? <History app={app} decidedAt={detail.data.decided_at} /> : null}
      <Decision user={row.user} app={app} decidedAt={detail.data.decided_at} />
    </Card>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  noWrap: { flexWrap: 'nowrap' },
  panel: { padding: Space.md - 2, gap: Space.sm - 2 },
  panelPhone: { padding: Space.md - 2 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  name: { ...TypeScale.displayCard, fontWeight: '800', color: Maple.navy },
  pillRow: { flexDirection: 'row', marginVertical: Space.xxs },
  where: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs + 1, marginTop: Space.xxs / 2 },
  meta: { ...TypeScale.meta, color: Maple.body },
  section: { ...TypeScale.cardTitle, fontWeight: '800', color: Maple.navy, marginTop: Space.xxs },
  check: { flexDirection: 'row', alignItems: 'center', gap: Space.xs + 1, paddingVertical: Space.xxs / 2 },
  checkLabel: { ...TypeScale.meta, color: Maple.navy },
  body: { ...TypeScale.meta, color: Maple.body },
  details: { gap: Space.xxs },
  group: { gap: Space.xxs },
  decide: { flexDirection: 'row', gap: Space.sm - 2, marginTop: Space.xxs },
  approve: { flex: 1.35, minWidth: 0 },
  decided: { ...TypeScale.meta, padding: Space.sm - 2, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft, color: Maple.navy },
});
