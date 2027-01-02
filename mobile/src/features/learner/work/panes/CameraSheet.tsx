/** The camera over the whole screen, for photographing written work page after page. */
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { WindowArea } from '@/components/ui/WindowArea';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { LocalFile } from '@/lib/network/feedback-media';

import { WorkButton } from '../WorkButton';

const QUALITY = 0.8;
const BUTTON = 72;

interface CameraSheetProps {
  readonly visible: boolean;
  /** Pages already in the work, so the next one is named after them. */
  readonly pages: number;
  /** Keeps one page; false when it could not and has said so, or why it could not. */
  readonly onPage: (page: LocalFile) => Promise<boolean | string>;
  readonly onClose: () => void;
}

export function CameraSheet({ visible, pages, onPage, onClose }: CameraSheetProps) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <WindowArea>{visible ? <Camera pages={pages} onPage={onPage} onClose={onClose} /> : null}</WindowArea>
    </Modal>
  );
}

function Camera({ pages, onPage, onClose }: Omit<CameraSheetProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const [permission, ask] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState('');

  const take = async () => {
    setBusy(true);
    setProblem('');
    try {
      const photo = await camera.current?.takePictureAsync({ quality: QUALITY });
      if (!photo) throw new Error('no picture');
      const kept = await onPage({ uri: photo.uri, name: `Page ${pages + 1}.jpg`, type: 'image/jpeg' });
      if (typeof kept === 'string') setProblem(kept);
    } catch {
      setProblem('That picture was not taken. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!permission) return <View style={styles.screen} />;
  if (!permission.granted) {
    return (
      <View style={[styles.screen, styles.asking]}>
        <Icon name="camera" size={36} color={Maple.white} />
        <Text style={styles.words}>
          {permission.canAskAgain ? 'Maple needs your camera to photograph your written work.' : 'The camera is off for Maple. Turn it on in this device’s settings, or upload photos instead.'}
        </Text>
        {permission.canAskAgain ? <WorkButton label="Use the camera" icon="camera" look="quiet" onPress={() => void ask()} /> : null}
        <WorkButton label="Close" look="quiet" onPress={onClose} />
      </View>
    );
  }
  const off = busy || !ready;
  return (
    <View style={styles.screen}>
      <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} onMountError={() => setProblem('The camera did not start. You can upload photos instead.')} />
      <Text style={[styles.words, styles.top, { marginTop: insets.top + Space.xxl }]} accessibilityLiveRegion="polite">
        {problem || (pages === 0 ? 'Fit the whole page in the picture.' : `${pages} ${pages === 1 ? 'page' : 'pages'} added. Turn to the next page.`)}
      </Text>
      <View style={[styles.bar, { bottom: insets.bottom + Space.xl }]}>
        <View style={styles.side} />
        <Pressable style={[styles.shutter, off && styles.shutterOff]} onPress={() => void take()} disabled={off} accessibilityRole="button" accessibilityLabel="Take the picture" accessibilityState={{ disabled: off, busy }}>
          {busy ? <ActivityIndicator color={Maple.blue} /> : null}
        </Pressable>
        <View style={styles.side}>
          <WorkButton label="Done" look="quiet" onPress={onClose} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Maple.navy },
  asking: { alignItems: 'center', justifyContent: 'center', gap: Space.md, padding: Space.xl },
  words: { ...TypeScale.label, color: Maple.white, textAlign: 'center' },
  top: { alignSelf: 'center', paddingHorizontal: Space.md, paddingVertical: Space.xs, borderRadius: Radii.control, backgroundColor: Maple.navy, overflow: 'hidden' },
  bar: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Space.xl },
  side: { width: 96, alignItems: 'flex-end' },
  shutter: { width: BUTTON, height: BUTTON, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, borderWidth: 5, borderColor: Maple.blueLine, backgroundColor: Maple.white },
  shutterOff: { opacity: 0.6 },
});
