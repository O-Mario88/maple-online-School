/** A teacher's recording on the parent's Academics page, drawn as the approved design's player. */
import { StyleSheet, Text, View } from 'react-native';

import { PlayButton, Wave } from '@/features/portal/PortalParts';
import type { VoiceFeedback } from '@/features/portal/portalTypes';
import { BODY } from '@/features/portal/tokens';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';
import { useSound } from '@/lib/media/use-sound';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function VoicePlayer({ voice, label }: { voice: VoiceFeedback; label: string }) {
  const { status, toggle } = useSound(apiLink(voice.url, API_URL), voice.seconds);
  const begun = status.currentTime > 0;
  return (
    <View style={styles.player}>
      <PlayButton playing={status.playing} onPress={toggle} size={40} label={label} />
      <Wave played={begun ? Math.min(1, status.currentTime / voice.seconds) : 1} bars={20} height={24} />
      <Text style={styles.time}>{clock(begun ? status.currentTime : voice.seconds)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  player: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  time: { fontSize: 15, color: BODY },
});
