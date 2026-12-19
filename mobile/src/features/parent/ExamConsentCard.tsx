/**
 * A parent's answer to their child's exam application (School Connect mockup 07's guardian consent): the learner
 * asks from the Candidate step, and the parent consents or declines here, in their own account. The card shows only
 * while a child has asked.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, Banner, Button, Card, ErrorText, Row } from '@/components/ui';
import { whenLabel } from '@/features/learner/exams/apply/candidateStep';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { toast } from '@/lib/toast';

type ConsentRequest = components['schemas']['ExamGuardianConsentRequest'];

const consentsKey = ['national-exams', 'guardian-consents'] as const;

function useConsents() {
  return useQuery({
    queryKey: consentsKey,
    queryFn: async (): Promise<ConsentRequest[]> => {
      const { data, error } = await api.GET('/api/v1/national-exams/guardian-consents/');
      if (error || !data) throw new Error(error?.detail ?? 'Could not load your children’s exam applications.');
      return data.results;
    },
  });
}

function useDecide() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ app, decision }: { app: number; decision: 'approved' | 'declined' }) => {
      const { error } = await api.POST('/api/v1/national-exams/guardian-consents/{app}/', { params: { path: { app } }, body: { decision } });
      if (error) throw new Error(error.detail ?? 'Could not record your answer.');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: consentsKey }),
  });
}

function Request({ r }: { r: ConsentRequest }) {
  const decide = useDecide();
  const detail = `${r.exam} ${r.year} at ${r.school_name} · ${r.reference}`;
  return (
    <>
      <Row icon="cap" title={`${r.learner_name} asks to sit ${r.exam} ${r.year}`} detail={detail} badge={r.status === 'requested' ? <Badge label="Waiting for you" tone="accent" /> : undefined} />
      {r.status === 'requested' ? (
        <Row
          title="Your consent"
          detail={r.requested_at ? `Asked on ${whenLabel(r.requested_at)}` : undefined}
          badge={
            <>
              <Button
                label="Consent"
                compact
                icon="check"
                busy={decide.isPending && decide.variables?.decision === 'approved'}
                onPress={() => decide.mutateAsync({ app: r.application, decision: 'approved' }).then(() => toast(`Consent given. We've told ${r.learner_name}.`))}
              />
              <Button
                label="Decline"
                compact
                variant="secondary"
                busy={decide.isPending && decide.variables?.decision === 'declined'}
                onPress={() => decide.mutateAsync({ app: r.application, decision: 'declined' }).then(() => toast(`Declined. We've told ${r.learner_name}.`))}
              />
            </>
          }
        />
      ) : (
        <Banner tone={r.status === 'approved' ? 'good' : 'info'} title={`${r.status === 'approved' ? 'You consented' : 'You declined'}${r.decided_at ? ` on ${whenLabel(r.decided_at)}` : ''}`} />
      )}
      {decide.error ? <ErrorText message={decide.error.message} /> : null}
    </>
  );
}

export function ExamConsentCard() {
  const query = useConsents();
  if (query.isError) return <ErrorText message={query.error.message} />;
  const requests = query.data ?? [];
  if (requests.length === 0) return null;
  return (
    <Card title="Exam applications" subtitle="Your consent to sit a national examination" icon="cap">
      {requests.map((r) => (
        <Request key={r.application} r={r} />
      ))}
    </Card>
  );
}
