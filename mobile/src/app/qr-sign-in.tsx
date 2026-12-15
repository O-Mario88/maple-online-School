import { router } from 'expo-router';
import Head from 'expo-router/head';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, EmptyState, Loading, Row, Screen } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { useQrSignIn } from '@/features/auth/quick/quick-api';
import { PreviewScreen, PublicFrame } from '@/features/preview/PreviewScreen';
import { useStyles } from '@/hooks/use-styles';
import { mockData } from '@/lib/mock';

const TITLE = 'Sign in with your phone';
const SUBTITLE = 'No password typed on a shared computer';

const GRID = 11;
const CELL = 18;
// A QR code stays black on white in both themes so phone cameras can read it.
const QR_PAPER = Maple.surface;
const QR_INK = Maple.navy;

/** A stand-in QR pattern: three corner squares and scattered dots. */
function isDark(i: number): boolean {
  const r = Math.floor(i / GRID);
  const c = i % GRID;
  const corner = (r < 3 && c < 3) || (r < 3 && c >= GRID - 3) || (r >= GRID - 3 && c < 3);
  if (corner) return !(r % (GRID - 2) === 1 && c % (GRID - 2) === 1);
  return ((i * 2654435761) >>> 0) % 7 < 3;
}

/** Seconds until the code runs out, counted down once a second. */
function useSecondsLeft(expiresAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(tick);
  }, []);
  return Math.max(0, Math.ceil((expiresAt - now) / 1_000));
}

function ShownCode({ code, expiresAt }: { code: string; expiresAt: number }) {
  const { styles } = useStyles(makeStyles);
  const left = useSecondsLeft(expiresAt);
  return (
    <Card title="Your sign-in code" icon="qr">
      <Text style={styles.code} accessibilityLabel={`Sign-in code ${code.split('').join(' ')}`}>
        {code}
      </Text>
      <Body>On your phone, open Maple, go to More, choose “Sign in on a computer” and type this code.</Body>
      <Body muted>{left > 0 ? `The code works for ${left} more seconds.` : 'Checking whether your phone approved it…'}</Body>
    </Card>
  );
}

/** A real build: a code from the API that a signed-in phone approves; this computer is then signed in as that person. */
function LiveQrSignIn() {
  const { state, renew } = useQrSignIn();
  useEffect(() => {
    if (state.status === 'signedIn') router.replace('/');
  }, [state.status]);
  let body;
  if (state.status === 'showing') body = <ShownCode code={state.code} expiresAt={state.expiresAt} />;
  else if (state.status === 'expired')
    body = <EmptyState icon="clock" title="This code ran out" body="Codes last 90 seconds. Show a new one and type it on your phone." action={<Button label="Show a new code" onPress={renew} />} />;
  else if (state.status === 'failed')
    body = <EmptyState icon="alert" title="We couldn’t get a code" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={renew} />} />;
  else body = <Loading label={state.status === 'signedIn' ? 'Signing you in' : 'Getting a code'} />;
  return (
    <PublicFrame>
      <Head>
        <title>Sign in with your phone | Maple</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <Screen title={TITLE} subtitle={SUBTITLE} width="narrow">
        {body}
        <Card title="Signing in on a phone?" icon="lock">
          <Row icon="person" title="Use your email and password instead" />
          <Button label="Back to sign in" variant="secondary" compact onPress={() => router.replace('/sign-in')} />
        </Card>
      </Screen>
    </PublicFrame>
  );
}

/**
 * Inventory 4: sign in on a shared computer with your phone, no password typed. A design build draws the sample
 * with its stand-in QR pattern; a real build shows a code from the API to type on the phone (no QR image: Maple has
 * no QR library yet, and a pattern nobody can scan would mislead).
 */
export default function QrSignInScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveQrSignIn />;
  return <SampleQrSignIn />;
}

function SampleQrSignIn() {
  const { styles } = useStyles(makeStyles);
  return (
    <PreviewScreen publicNav back title={TITLE} subtitle={SUBTITLE} width="narrow">
      {(m) => {
        const q = m.publicPages.qrSignIn;
        return (
          <>
            <Card title={q.device} icon="qr">
              <View style={styles.qr} accessibilityLabel={`Sign-in code ${q.code}`} accessible>
                {Array.from({ length: GRID * GRID }, (_, i) => (
                  <View key={i} style={[styles.cell, isDark(i) && styles.on]} />
                ))}
              </View>
              <Text style={styles.code}>{q.code}</Text>
              <Body muted>{`Open Maple on your phone, tap Scan, and point it here. The code changes in ${q.expiresInSeconds} seconds.`}</Body>
            </Card>
            <Card title="Signing in on a phone?" icon="lock">
              <Row icon="person" title="Use your email and password instead" />
              <Button label="Back to sign in" variant="secondary" compact onPress={() => router.replace('/sign-in')} />
            </Card>
          </>
        );
      }}
    </PreviewScreen>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    qr: { width: GRID * CELL + Spacing.two * 2, height: GRID * CELL + Spacing.two * 2, flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'center', padding: Spacing.two, borderRadius: Radius.lg, backgroundColor: QR_PAPER },
    cell: { width: CELL, height: CELL },
    on: { backgroundColor: QR_INK },
    code: { ...Type.title, color: t.text, textAlign: 'center', letterSpacing: 4 },
  });
}
