import { type Picture } from '@/components/picture';
import { lazy, Suspense } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Modal } from '@/components/ui/Modal';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

/** The player loads when a video first opens (its own script on the web), so pages that offer one keep it off their first load. */
const Player = lazy(() => import('./VideoPlayer').then((m) => ({ default: m.Player })));

/** "1:45" or "2 min" as seconds; two minutes when it can't be read. */
export function lengthSeconds(length?: string): number {
  if (!length) return 120;
  const mm = /(\d+):(\d{2})/.exec(length);
  if (mm) return Number(mm[1]) * 60 + Number(mm[2]);
  const min = /(\d+)\s*min/.exec(length);
  return min ? Number(min[1]) * 60 : 120;
}

/** A video in a sheet: the poster with a working player (simulated playback on sample data). */
export function VideoSheet({ visible, poster, title, seconds = 120, onClose }: { visible: boolean; poster?: Picture; title: string; seconds?: number; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        {visible ? (
          <Suspense fallback={<ActivityIndicator color={Maple.surface} accessibilityLabel="Loading video" />}>
            <Player poster={poster} title={title} seconds={seconds} onClose={onClose} />
          </Suspense>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: Overlay.tint040810A82 },
});
