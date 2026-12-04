/**
 * Teacher applications in Maple Command's Verification Queue: the applications sent, approved or
 * declined; one opened to every answer and its documents; then approved (the account becomes a verified
 * teacher) or declined with a reason the teacher sees in their inbox and on their application.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, EmptyState, ErrorText, Field, KeyValue, Loading, Segmented, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import {
  type Answers,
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
} from '../public/for-teachers/apply/application';
import { DocumentRows } from '../public/for-teachers/apply/FormParts';
import { type QueueStatus, useApplicationDetail, useApplicationQueue, useApproveApplication, useDeclineApplication } from './teacher-applications-api';

type Summary = components['schemas']['TeacherApplicationSummary'];

const STATUSES: readonly { value: QueueStatus; label: string }[] = [
  { value: 'submitted', label: 'Waiting' },
  { value: 'approved', label: 'Approved' },
  { value: 'declined', label: 'Declined' },
];
const REASON_LIMIT = 500;

const dateOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const or = (s: string) => (s.trim() ? s : '—');

/** Every answer, as the reviewer reads it. */
function answerItems(a: Answers) {
  return [
    { label: 'Phone', value: a.phone ? `${a.dial_code} ${a.phone}` : '—' },
    { label: 'Country', value: a.country ? countryName(a.country) : '—' },
    { label: 'City or town', value: or(a.city) },
    { label: 'Date of birth', value: or(a.birth_date) },
    { label: 'Gender', value: a.gender ? labelOf(GENDERS, a.gender) : '—' },
    { label: 'Short bio', value: or(a.bio) },
    { label: 'Subjects', value: or(a.subjects.join(', ')) },
    { label: 'Curricula', value: or(labelsOf(CURRICULA, a.curricula)) },
    { label: 'Levels', value: or(labelsOf(LEVELS, a.levels)) },
    { label: 'Teaching modes', value: or(labelsOf(MODES, a.modes)) },
    { label: 'Languages', value: or([labelsOf(LANGUAGES, a.languages.filter((l) => l !== 'other')), a.other_language].filter(Boolean).join(', ')) },
    { label: 'Experience', value: a.experience ? labelOf(EXPERIENCE, a.experience) : '—' },
    { label: 'Occupation', value: a.occupation ? labelOf(OCCUPATIONS, a.occupation) : '—' },
    { label: 'Qualifications', value: or(a.education.map((e) => `${labelOf(DEGREES, e.level)}: ${e.title}, ${e.institution} (${e.year || '—'})`).join('\n')) },
    { label: 'Certificates', value: or(a.certificates.map((c) => (c.year ? `${c.name} (${c.year})` : c.name)).join('\n')) },
    { label: 'Taught at', value: or(a.work.map((w) => `${w.role}, ${w.institution} (${w.from}–${w.to || 'now'})`).join('\n')) },
  ];
}

function Decide({ user, status }: { user: number; status: Summary['status'] }) {
  const approve = useApproveApplication();
  const decline = useDeclineApplication();
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  if (status !== 'submitted') return null;
  const failed = (r: { status: string; error?: Error }) => setProblem(r.status === 'failed' && r.error ? r.error.message : null);
  return (
    <View style={s.decide}>
      <Button label="Approve and verify" icon="verified" busy={approve.busy} onPress={async () => failed(await approve.submit(user))} />
      <Field label="Reason the teacher will see" value={reason} onChangeText={setReason} maxLength={REASON_LIMIT} multiline placeholder="What they need to change before they submit again." />
      <Button
        label="Decline with this reason"
        icon="close"
        variant="secondary"
        disabled={reason.trim() === ''}
        busy={decline.busy}
        onPress={async () => failed(await decline.submit({ user, reason: reason.trim() }))}
      />
      <ErrorText message={problem} />
    </View>
  );
}

function Opened({ user }: { user: number }) {
  const detail = useApplicationDetail(user);
  if (detail.isError) return <ErrorText message="Could not load that application." />;
  if (!detail.data) return <Loading label="Loading the application" />;
  const app = applicationFromApi(detail.data, API_URL);
  return (
    <View style={s.opened}>
      <Text style={s.name}>{app.fullName}</Text>
      <Text style={s.meta}>
        {app.email}
        {app.submittedAt ? ` · sent ${dateOf(app.submittedAt)}` : ''}
      </Text>
      {app.declineReason ? <Text style={s.meta}>Declined: {app.declineReason}</Text> : null}
      <KeyValue items={answerItems(app.answers)} />
      <Text style={s.heading}>Documents</Text>
      {app.documents.length === 0 ? <Text style={s.meta}>No documents uploaded.</Text> : <DocumentRows docs={app.documents} />}
      <Decide user={user} status={app.status} />
    </View>
  );
}

export function TeacherApplications() {
  const [status, setStatus] = useState<QueueStatus>('submitted');
  const [open, setOpen] = useState<number | null>(null);
  const queue = useApplicationQueue(status);
  const rows = queue.data;
  return (
    <Card title="Teacher applications" subtitle="Open an application to read it and its documents, then approve or decline it." icon="cap">
      <Segmented
        label="Applications"
        options={STATUSES}
        value={status}
        onChange={(v) => {
          setStatus(v);
          setOpen(null);
        }}
      />
      {queue.isError ? <ErrorText message="Could not load the teacher applications." /> : null}
      {!queue.isError && !rows ? <Loading label="Loading the teacher applications" /> : null}
      {rows && rows.length === 0 ? <EmptyState icon="clipboard" title="No applications here" /> : null}
      {(rows ?? []).map((r) => (
        <View key={r.user} style={s.entry}>
          <Tap label={`Open ${r.full_name}'s application`} selected={open === r.user} onPress={() => setOpen(open === r.user ? null : r.user)} style={[s.row, open === r.user && s.rowOn]} hoverStyle={s.rowHover}>
            <Text style={s.name}>{r.full_name}</Text>
            <Text style={s.meta}>
              {[r.email, r.subjects.join(', '), r.country ? countryName(r.country) : '', r.submitted_at ? `sent ${dateOf(r.submitted_at)}` : ''].filter(Boolean).join(' · ')}
            </Text>
          </Tap>
          {open === r.user ? <Opened user={r.user} /> : null}
        </View>
      ))}
    </Card>
  );
}

const s = StyleSheet.create({
  entry: { gap: Space.xs },
  row: { gap: Space.xxs, padding: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  rowOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  rowHover: { backgroundColor: Maple.subtle },
  name: { ...TypeScale.cardTitle, color: Maple.navy },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  heading: { ...TypeScale.label, fontWeight: '700', color: Maple.navy, marginTop: Space.sm },
  opened: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.canvas },
  decide: { gap: Space.sm, marginTop: Space.sm },
});
