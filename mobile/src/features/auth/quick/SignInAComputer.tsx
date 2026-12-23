import { CameraView, useCameraPermissions } from 'expo-camera';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, Body, Button, Card, ErrorText, Field } from '@/components/ui';
import { Radius } from '@/constants/theme';
import { scannedCode, typedCode, useApproveCode } from '@/features/auth/quick/quick-api';

/** The camera window's side, wide enough to frame the code on a computer screen. */
const WINDOW = 240;
const NOT_A_CODE = 'That QR code isn’t a Maple sign-in code. Point the camera at the code on the computer’s sign-in page.';
const CAMERA_OFF = 'The camera is off for Maple. Allow it in this device’s settings, or type the code instead.';

/**
 * A signed-in phone signs a shared computer in (/qr-sign-in): it scans the QR code the computer shows, or types the
 * code under it, and then confirms. Scanning only fills the code in, so nobody is signed in by a camera alone.
 */
export function SignInAComputer() {
  const approve = useApproveCode();
  const [camera, askForCamera] = useCameraPermissions();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [scanning, setScanning] = useState(false);

  const send = async () => {
    const shown = typedCode(code);
    if (!shown) return setProblem('The code is MPL- and four letters or numbers, as the computer shows it.');
    setProblem(null);
    const sent = await approve.submit(shown);
    if (sent.status === 'failed') setProblem(sent.error.message);
    if (sent.status === 'done') {
      setDone(true);
      setCode('');
    }
  };

  const scan = async () => {
    setProblem(null);
    setDone(false);
    const allowed = camera?.granted ? camera : await askForCamera();
    if (!allowed.granted) return setProblem(CAMERA_OFF);
    setScanning(true);
  };

  const read = ({ data }: { data: string }) => {
    const shown = scannedCode(data);
    if (!shown) return setProblem(NOT_A_CODE);
    setCode(shown);
    setProblem(null);
    setScanning(false);
  };

  return (
    <Card title="Sign in on a computer" subtitle="On a shared computer, open Maple and choose “Sign in with your phone”" icon="qr">
      {done ? <Banner tone="good" title="The computer is signing in as you" body="Sign out on it when you finish, so the next person can’t use your account." /> : null}
      {scanning ? (
        <View style={styles.window}>
          <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={read} />
        </View>
      ) : null}
      {scanning ? <Button label="Close the camera" variant="secondary" compact onPress={() => setScanning(false)} /> : <Button label="Scan" icon="qr" variant="secondary" compact onPress={scan} />}
      <Field label="Code on the computer" placeholder="MPL-XXXX" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={9} />
      <ErrorText message={problem} />
      <Body muted>Only scan or type a code shown on a computer in front of you: it signs that computer in as you.</Body>
      <Button label="Sign the computer in" icon="check" onPress={send} busy={approve.busy} />
    </Card>
  );
}

const styles = StyleSheet.create({
  window: { width: WINDOW, height: WINDOW, alignSelf: 'center', borderRadius: Radius.lg, overflow: 'hidden' },
});
