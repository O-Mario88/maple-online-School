import { router, useLocalSearchParams } from 'expo-router';
import Head from 'expo-router/head';
import { type ReactNode, useMemo, useState } from 'react';

import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { type Answered, type ConsentLink, useConsentLink, useDecideConsent } from '@/features/auth/consent/consent-api';
import { ConsentView } from '@/features/auth/consent/ConsentView';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';
import { toast } from '@/lib/toast';

const TITLE = 'Your consent';
const SUBTITLE = "Your child's account opens once you agree";
const AGREED = 'Thank you. The account is open, so your child can sign in now.';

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

/**
 * The guardian's answer on the approved design: what they allow, then agree or not now. Agreeing opens the account;
 * "Not now" is kept as a no, so the learner knows to ask again. No name is asked (Edwin, 23 Dec 2026).
 */
function Answer({ token, link }: { token: string; link: ConsentLink }) {
  const [problem, setProblem] = useState<string | null>(null);
  const decide = useDecideConsent(token);
  const answer = async (body: Answered, said: string, next: '/sign-in' | '/welcome') => {
    setProblem(null);
    const sent = await decide.submit(body);
    if (sent.status === 'failed') setProblem(sent.error.message);
    if (sent.status !== 'done') return;
    toast(said);
    router.replace(next);
  };
  return (
    <ConsentView
      c={{ child: link.learner, age: link.age, school: link.school, asks: link.asks }}
      busy={decide.busy}
      problem={problem}
      onAgree={(permissions) => answer({ agree: true, permissions }, AGREED, '/sign-in')}
      onNotNow={() => answer({ agree: false }, `Maple has kept your answer. ${link.learner} can ask you again later.`, '/welcome')}
    />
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
 * Inventory 5: a parent or guardian agrees to a learner's account. Both builds draw the approved design: a design
 * build on the sample, a real build on the request the emailed link opens (/consent?token=…), whose three switches
 * the API keeps and enforces.
 */
export default function ConsentScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveConsent />;
  return (
    <PreviewScreen publicNav title={TITLE} subtitle={SUBTITLE} width="narrow">
      {(m) => (
        <ConsentView
          c={m.publicPages.consent}
          onAgree={() => {
            toast(AGREED);
            router.replace('/sign-in');
          }}
          onNotNow={() => router.replace('/welcome')}
        />
      )}
    </PreviewScreen>
  );
}
