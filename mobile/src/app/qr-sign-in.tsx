import { router } from 'expo-router';
import Head from 'expo-router/head';
import { useEffect, useMemo, useState } from 'react';

import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { useQrSignIn } from '@/features/auth/quick/quick-api';
import { QrSignInView } from '@/features/auth/quick/QrSignInView';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';

const TITLE = 'Sign in with your phone';
const SUBTITLE = 'No password typed on a shared computer';

/** Seconds until the code runs out, counted down once a second. */
function useSecondsLeft(expiresAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(tick);
  }, []);
  return Math.max(0, Math.ceil((expiresAt - now) / 1_000));
}

function ShownCode({ code, device, expiresAt }: { code: string; device: string; expiresAt: number }) {
  return <QrSignInView device={device} code={code} secondsLeft={useSecondsLeft(expiresAt)} />;
}

/** A real build: a code from the API that a signed-in phone approves; this computer is then signed in as that person. */
function LiveQrSignIn() {
  const { state, renew } = useQrSignIn();
  useEffect(() => {
    if (state.status === 'signedIn') router.replace('/');
  }, [state.status]);
  let body;
  if (state.status === 'showing') body = <ShownCode code={state.code} device={state.device} expiresAt={state.expiresAt} />;
  else if (state.status === 'expired')
    body = <EmptyState icon="clock" title="This code ran out" body="Codes last 90 seconds. Show a new one and scan it with your phone." action={<Button label="Show a new code" onPress={renew} />} />;
  else if (state.status === 'failed')
    body = <EmptyState icon="alert" title="We couldn’t get a code" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={renew} />} />;
  else body = <Loading label={state.status === 'signedIn' ? 'Signing you in' : 'Getting a code'} />;
  return (
    <PublicFrame>
      <Head>
        <title>Sign in with your phone | Maple</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <Screen back title={TITLE} subtitle={SUBTITLE} width="narrow">
        {body}
      </Screen>
    </PublicFrame>
  );
}

/**
 * Inventory 4: sign in on a shared computer with your phone, no password typed. Both builds draw the approved
 * design with a QR code a phone can read: a design build on the sample, a real build on a code from the API that a
 * signed-in phone scans (More › Sign in on a computer › Scan) or types.
 */
export default function QrSignInScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveQrSignIn />;
  return (
    <PreviewScreen publicNav back title={TITLE} subtitle={SUBTITLE} width="narrow">
      {(m) => {
        const q = m.publicPages.qrSignIn;
        return <QrSignInView device={q.device} code={q.code} secondsLeft={q.expiresInSeconds} />;
      }}
    </PreviewScreen>
  );
}
