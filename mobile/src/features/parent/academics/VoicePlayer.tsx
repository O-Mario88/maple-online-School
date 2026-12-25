/** A teacher's recording on the parent's Academics page, drawn as the approved design's player. */
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { StyleSheet, Text, View } from 'react-native';

import { PlayButton, Wave } from '@/features/portal/PortalParts';
import type { VoiceFeedback } from '@/features/portal/portalTypes';
import { BODY } from '@/features/portal/tokens';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function VoicePlayer({ voice, label }: { voice: VoiceFeedback; label: string }) {
  const player = useAudioPlayer(apiLink(voice.url, API_URL));
  const status = useAudioPlayerStatus(player);
  const begun = status.currentTime > 0;
  const press = () => {
    if (status.playing) {
      player.pause();
      return;
    }
    if (status.didJustFinish || status.currentTime >= voice.seconds) void player.seekTo(0);
    player.play();
  };
  return (
    <View style={styles.player}>
      <PlayButton playing={status.playing} onPress={press} size={40} label={label} />
      <Wave played={begun ? Math.min(1, status.currentTime / voice.seconds) : 1} bars={20} height={24} />
      <Text style={styles.time}>{clock(begun ? status.currentTime : voice.seconds)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  player: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  time: { fontSize: 15, color: BODY },
});
