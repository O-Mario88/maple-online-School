import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Body, Button, Card, Chip, ChipRow, ErrorText, Field } from '@/components/ui';
import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';
import { parseEmails } from '@/lib/school/invites';

const ROLES: readonly { value: string; label: string }[] = [
  { value: 'subject_teacher', label: 'Teachers' },
  { value: 'class_teacher', label: 'Class teachers' },
  { value: 'deputy', label: 'Deputies' },
  { value: 'registrar', label: 'Registrar (fees)' },
  { value: 'student', label: 'Students' },
];

/** Invite staff or learners to one school by email. */
export function InvitePeopleCard({ school, name }: { school: number; name: string }) {
  const client = useQueryClient();
  const [text, setText] = useState('');
  const [role, setRole] = useState('subject_teacher');
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const send = useSubmit(
    async (body: { emails: string[]; role: string }, key) => {
      const { data, error } = await api.POST('/api/v1/institutions/{id}/bulk_invite/', { params: { path: { id: school }, header: { 'Idempotency-Key': key } }, body });
      if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not send the invitations.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['members'] }),
  );

  const invite = async () => {
    const { valid, invalid } = parseEmails(text);
    if (invalid.length > 0 || valid.length === 0) {
      setProblem(invalid.length ? `These aren't email addresses: ${invalid.join(', ')}` : 'Paste at least one email address.');
      return;
    }
    setProblem(null);
    const sent = await send.submit({ emails: valid, role });
    if (sent.status === 'failed') return setProblem(sent.error.message);
    if (sent.status !== 'done') return;
    setDone(`${sent.value.detail} Each person gets an email: new staff choose a password from it, and people with an account accept from their school page.`);
    setText('');
  };

  return (
    <Card title={`Invite people to ${name}`} icon="people">
      <ChipRow>
        {ROLES.map((r) => (
          <Chip key={r.value} label={r.label} selected={role === r.value} onPress={() => setRole(r.value)} />
        ))}
      </ChipRow>
      <Field label="Email addresses (one per line)" value={text} onChangeText={setText} multiline autoCapitalize="none" keyboardType="email-address" />
      <ErrorText message={problem} />
      {done ? <Body>{done}</Body> : null}
      <Button label="Send invitations" busyLabel="Sending…" onPress={invite} busy={send.busy} />
    </Card>
  );
}
