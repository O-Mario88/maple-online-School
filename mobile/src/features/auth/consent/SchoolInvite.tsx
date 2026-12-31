/**
 * A guardian with no Maple account answers a school's invitation to their child, from the link emailed to them
 * (/consent?invitation=…). It is drawn from the shared parts, like the consent page beside it.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Banner, Button, EmptyState, ErrorText, Loading } from '@/components/ui';
import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

import { isConsentToken } from './consent-api';

const NOT_FOUND = 404;
const GONE = 410;
const LINK = '/api/v1/learner-invitations/link/{token}/' as const;

type Outcome = 'waiting' | 'joined' | 'declined';

const UNKNOWN = <EmptyState icon="lock" title="This link isn’t recognised" body="Open the link exactly as it arrived in your email." />;
const USED = <EmptyState icon="lock" title="This link can’t be used" body="It has expired or was already used. Ask the school to send a new one." />;

const SAID: Record<Outcome, (learner: string, school: string) => string> = {
  joined: (learner, school) => `${learner} has joined ${school}.`,
  waiting: (learner, school) => `${learner} joins ${school} once they accept in Maple too.`,
  declined: (learner, school) => `${learner} won’t be joining ${school}. Nothing about their account changes.`,
};

export function SchoolInvite({ token }: { readonly token: string }) {
  const [done, setDone] = useState<Outcome | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const valid = isConsentToken(token);
  const at = { params: { path: { token } } };
  const link = useQuery({
    enabled: valid,
    queryKey: ['school-invite-link', token],
    queryFn: async () => {
      const { data, error, response } = await api.GET(LINK, at);
      if (response.status === NOT_FOUND) return 'unknown' as const;
      if (response.status === GONE) return 'used' as const;
      if (error || !data) throw new Error('Could not open the link.');
      return data;
    },
    // A private link: read it fresh, never from a cache another visit left.
    gcTime: 0,
    retry: 1,
  });
  const answer = useSubmit(async (accept: boolean) => {
    const { data, error } = await api.POST(LINK, { ...at, body: { accept } });
    if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Your answer didn’t go through. Please try again.');
    return data.status;
  });
  if (!valid) return UNKNOWN;
  if (link.isError) return <EmptyState icon="alert" title="The link didn’t open" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={() => void link.refetch()} />} />;
  if (!link.data) return <Loading label="Opening the link" />;
  if (link.data === 'unknown') return UNKNOWN;
  if (link.data === 'used') return USED;
  const { learner, school, class: into } = link.data;
  if (done) return <EmptyState icon="check" title="Thank you" body={SAID[done](learner, school)} />;
  const send = async (accept: boolean) => {
    setProblem(null);
    const sent = await answer.submit(accept);
    if (sent.status === 'failed') setProblem(sent.error.message);
    if (sent.status === 'done') setDone(sent.value);
  };
  return (
    <>
      <Banner
        tone="info"
        title={`${school} has invited ${learner} to join it`}
        body={`${into ? `They would be in ${into}. ` : ''}The school could then set ${learner} work and see how they are doing. ${learner} keeps their own work.`}
      />
      <ErrorText message={problem} />
      <Button label={`I agree, ${learner} can join`} icon="check" onPress={() => send(true)} busy={answer.busy} />
      <Button label="Decline" variant="ghost" compact onPress={() => send(false)} disabled={answer.busy} />
    </>
  );
}
