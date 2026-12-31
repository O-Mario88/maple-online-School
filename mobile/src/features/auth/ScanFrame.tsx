import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { Image, type Picture } from '@/components/picture';

export const CAMERA_OFF = 'The camera is off for Maple. Allow it in this device’s settings, or type the code instead.';

export interface Scanner {
  open: boolean;
  problem: string | null;
  start: () => Promise<void>;
  read: (code: { data: string }) => void;
}

/**
 * The camera behind a page that scans a printed code: it asks for the camera when the person opens it, and closes once a
 * code is taken. `take` answers why a QR code won't do, or null when it was the right kind.
 */
export function useScanner(take: (data: string) => string | null): Scanner {
  const [camera, ask] = useCameraPermissions();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The camera can report the same code again before the page has drawn itself without it.
  const taken = useRef(false);
  const start = async () => {
    setProblem(null);
    const allowed = camera?.granted ? camera : await ask();
    if (!allowed.granted) return setProblem(CAMERA_OFF);
    taken.current = false;
    setOpen(true);
  };
  const read = ({ data }: { data: string }) => {
    if (taken.current) return;
    const why = take(data);
    setProblem(why);
    if (why) return;
    taken.current = true;
    setOpen(false);
  };
  return { open, problem, start, read };
}

/** The design's scan frame: its picture until the camera is open, then what the camera sees. */
export function ScanFrame({ scanner, picture, label, style }: { scanner: Pick<Scanner, 'open' | 'read'>; picture: Picture; label: string; style: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.frame, style]}>
      {scanner.open ? (
        <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={scanner.read} />
      ) : (
        <Image source={picture} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={label} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ frame: { overflow: 'hidden' } });
