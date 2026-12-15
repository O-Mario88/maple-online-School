import { router, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { type ReactNode, useMemo, useState } from 'react';

import { Banner, Body, Button, Card, EmptyState, ErrorText, Field, Loading, Screen, ToggleRow } from '@/components/ui';
import { type ConsentLink, type Decided, useConsentLink, useDecideConsent } from '@/features/auth/consent/consent-api';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

const TITLE = 'Your consent';
const SUBTITLE = "Your child's account opens once you agree";

/** "15 Dec 2026" in the guardian's own calendar. */
const dayOf = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** The real page's frame: a private link, never indexed by search engines. */
function Private({ children }: { children: ReactNode }) {
  return (
    <PublicFrame>
      <Head>
        <title>Guardian consent | Maple</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <Screen title={TITLE} subtitle={SUBTITLE} width="narrow">
        {children}
      </Screen>
    </PublicFrame>
  );
}

/** The guardian's answer: their name, then agree or decline. Agreeing opens the account; declining keeps it closed. */
function Answer({ token, link }: { token: string; link: ConsentLink }) {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<Decided | null>(null);
  const decide = useDecideConsent(token);
  const who = link.learner;
  const answer = async (agree: boolean) => {
    const guardian = name.trim();
    if (!guardian) {
      setProblem('Enter your full name.');
      return;
    }
    setProblem(null);
    const sent = await decide.submit({ agree, guardian_name: guardian });
    if (sent.status === 'failed') setProblem(sent.error.message);
    if (sent.status === 'done') setDone(sent.value);
  };
  if (done?.status === 'approved') return <Banner tone="good" title={`Thank you. ${who}’s account is open`} body={`${who} can sign in and start learning now.`} />;
  if (done) return <Banner tone="info" title={`${who}’s account stays closed`} body={`Maple has kept your answer. ${who} can ask you again later.`} />;
  const age = typeof link.age === 'number' ? ` (${link.age})` : '';
  const through = link.school ? `Through ${link.school}. ` : '';
  return (
    <>
      <Banner tone="info" title={`${who}${age} wants to join Maple`} body={`${through}Learners under 18 need a parent or guardian to agree.`} />
      <Card title="What you’re agreeing to" icon="hand">
        <Body>{`Agreeing opens ${who}’s account so they can sign in and learn on Maple. Saying no keeps it closed; ${who} can ask you again later.`}</Body>
        <Body muted>{`This link works once, until ${dayOf(link.expires_at)}.`}</Body>
      </Card>
      <Field label="Your full name" placeholder="As you'd sign a form" value={name} onChangeText={setName} autoComplete="name" maxLength={120} />
      <ErrorText message={problem} />
      <Button label="I agree, open the account" icon="check" onPress={() => answer(true)} busy={decide.busy} />
      <Button label="No, keep it closed" variant="ghost" compact onPress={() => answer(false)} disabled={decide.busy} />
    </>
  );
}

/** A real build: the request the emailed link opens, from the API. */
function LiveConsent() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const state = useConsentLink(token);
  let body: ReactNode;
  if (state.status === 'loading') body = <Loading label="Opening the link" />;
  else if (state.status === 'invalid') body = <EmptyState icon="lock" title="This link isn’t recognised" body="Open the link exactly as it arrived in your email." />;
  else if (state.status === 'gone') body = <EmptyState icon="lock" title="This link can’t be used" body="It has expired or was already used. Ask the learner to send you a new one." />;
  else if (state.status === 'failed')
    body = <EmptyState icon="alert" title="The link didn’t open" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={state.retry} />} />;
  else body = <Answer token={token ?? ''} link={state.link} />;
  return <Private>{body}</Private>;
}

/**
 * Inventory 5: a parent or guardian agrees to a learner's account. A design build draws the sample; a real build
 * opens the request from the emailed link (/consent?token=…) on the API. The sample's permission toggles are left
 * out of the real page, since nothing would enforce them.
 */
export default function ConsentScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveConsent />;
  return (
    <PreviewScreen publicNav title={TITLE} subtitle={SUBTITLE} width="narrow">
      {(m) => {
        const c = m.publicPages.consent;
        return (
          <>
            <Banner tone="info" title={`${c.child} (${c.age}) wants to join Maple`} body={`Through ${c.school}. Children under 13 need a parent's say-so.`} />
            <Card title="What you allow" subtitle="Change any of these later in Settings" icon="hand">
              {c.asks.map((a) => (
                <ToggleRow key={a.label} label={a.label} initial={a.on} />
              ))}
            </Card>
            <Button label="I agree, open the account" icon="check" onPress={() => { toast('Thank you. The account is open, so your child can sign in now.'); router.replace('/sign-in'); }} />
            <Button label="Not now" variant="ghost" compact onPress={() => router.replace('/welcome')} />
          </>
        );
      }}
    </PreviewScreen>
  );
}
