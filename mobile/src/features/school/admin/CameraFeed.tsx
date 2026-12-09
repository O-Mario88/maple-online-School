import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';
import { Pressable, StyleSheet } from 'react-native';

/** The same badge held in front of the camera is read once, not on every frame. */
const SAME_BADGE_MS = 3000;

/**
 * The scanner's camera in real builds: the back camera reading QR codes inside the design's frame. Until the person
 * allows the camera, tapping the frame asks for it.
 */
export function CameraFeed({ onCode }: { onCode: (code: string) => void }) {
  const [permission, ask] = useCameraPermissions();
  const lastRead = useRef<{ code: string; at: number } | null>(null);
  if (!permission?.granted) {
    // The design's frame and QR mark stay in view; tapping the frame asks for the camera (the hint below says so).
    const denied = permission !== null && !permission.canAskAgain;
    return (
      <Pressable
        style={styles.ask}
        onPress={() => void ask()}
        disabled={denied}
        accessibilityRole="button"
        accessibilityLabel={denied ? 'The camera is off for Maple. Allow it in this device’s settings to scan badges' : 'Allow the camera to scan badges'}
      />
    );
  }
  const read = ({ data }: { data: string }) => {
    const now = Date.now();
    const last = lastRead.current;
    if (last && last.code === data && now - last.at < SAME_BADGE_MS) return;
    lastRead.current = { code: data, at: now };
    onCode(data);
  };
  return <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={read} />;
}

const styles = StyleSheet.create({
  ask: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
