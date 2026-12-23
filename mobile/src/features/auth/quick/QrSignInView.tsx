import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Body, Button, Card, Row } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { qrPath } from '@/lib/qr';

/** The design's box: eleven 18-point squares a side, as approved, now holding a code a phone can read. */
const BOX = 11 * 18;
// A QR code stays dark on light in both themes so phone cameras can read it.
const QR_PAPER = Maple.surface;
const QR_INK = Maple.navy;

interface QrSignInViewProps {
  /** What the computer showing the code is called. */
  device: string;
  /** The sign-in code, "MPL-4K7Q": drawn as the QR code and written under it. */
  code: string;
  /** Seconds until the code runs out; at none, the page is checking whether a phone approved it. */
  secondsLeft: number;
}

/**
 * Inventory 4, the approved design: a shared computer shows a QR code for a signed-in phone to scan, the same code
 * in letters, and how long it lasts. The QR code is real (Edwin, 23 Dec 2026): it holds the code and nothing else.
 */
export function QrSignInView({ device, code, secondsLeft }: QrSignInViewProps) {
  const { styles } = useStyles(makeStyles);
  const qr = useMemo(() => qrPath(code), [code]);
  const lasts =
    secondsLeft > 0
      ? `Open Maple on your phone, tap Scan, and point it here. The code changes in ${secondsLeft} seconds.`
      : 'Checking whether your phone approved it…';
  return (
    <>
      <Card title={device} icon="qr">
        <View style={styles.qr} accessibilityRole="image" accessibilityLabel={`Sign-in code ${code}`} accessible>
          <Svg width={BOX} height={BOX} viewBox={`0 0 ${qr.size} ${qr.size}`}>
            <Path d={qr.d} fill={QR_INK} />
          </Svg>
        </View>
        <Text style={styles.code}>{code}</Text>
        <Body muted>{lasts}</Body>
      </Card>
      <Card title="Signing in on a phone?" icon="lock">
        <Row icon="person" title="Use your email and password instead" />
        <Button label="Back to sign in" variant="secondary" compact onPress={() => router.replace('/sign-in')} />
      </Card>
    </>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    qr: { width: BOX + Spacing.two * 2, height: BOX + Spacing.two * 2, alignSelf: 'center', padding: Spacing.two, borderRadius: Radius.lg, backgroundColor: QR_PAPER },
    code: { ...Type.title, color: t.text, textAlign: 'center', letterSpacing: 4 },
  });
}
