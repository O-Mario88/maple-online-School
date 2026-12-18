/**
 * The voice notes and files on a teacher's feedback (Q&A with Learners): a voice note plays in place with
 * its length, a file opens in the browser or the device's viewer, and while the teacher is still writing
 * each has a remove button. A recording in progress shows its running time.
 */
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { type FeedbackFile, voiceLength } from '@/lib/network/review';

import { Qa } from './qa-style';

function Remove({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Tap onPress={onPress} label={label} style={s.remove}>
      <Icon name="close" size={13} color={Qa.muted} strokeWidth={2.4} />
    </Tap>
  );
}

function VoiceNote({ file, onRemove }: { file: FeedbackFile; onRemove?: () => void }) {
  const player = useAudioPlayer(file.url);
  const status = useAudioPlayerStatus(player);
  const playing = status.playing;
  const toggle = () => {
    if (playing) {
      player.pause();
      return;
    }
    if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration)) void player.seekTo(0);
    player.play();
  };
  const shown = playing || status.currentTime > 0 ? status.currentTime * 1000 : file.durationMs;
  return (
    <View style={s.chip}>
      <Tap onPress={toggle} label={playing ? 'Pause the voice note' : 'Play the voice note'} style={s.play}>
        <Icon name={playing ? 'pause' : 'playFill'} size={13} color={Qa.white} />
      </Tap>
      <Icon name="waveform" size={18} color={Qa.blue} />
      <Text style={s.chipText}>{voiceLength(shown)}</Text>
      {onRemove ? <Remove label="Remove the voice note" onPress={onRemove} /> : null}
    </View>
  );
}

function FileChip({ file, onRemove }: { file: FeedbackFile; onRemove?: () => void }) {
  const name = file.name || 'Attachment';
  return (
    <View style={s.chip}>
      <Tap onPress={() => void Linking.openURL(file.url)} label={`Open ${name}`} style={s.open}>
        <Icon name={file.contentType.startsWith('image/') ? 'image' : 'doc'} size={16} color={Qa.blue} />
        <Text style={s.chipText} numberOfLines={1}>
          {name}
        </Text>
      </Tap>
      {onRemove ? <Remove label={`Remove ${name}`} onPress={onRemove} /> : null}
    </View>
  );
}

/** The feedback's voice note and files; with onRemove, the teacher can still take one off. */
export function FeedbackFiles({ files, onRemove }: { files: readonly FeedbackFile[]; onRemove?: (media: string) => void }) {
  if (!files.length) return null;
  return (
    <View style={s.row}>
      {files.map((f) =>
        f.kind === 'voice' ? (
          <VoiceNote key={f.media} file={f} {...(onRemove ? { onRemove: () => onRemove(f.media) } : {})} />
        ) : (
          <FileChip key={f.media} file={f} {...(onRemove ? { onRemove: () => onRemove(f.media) } : {})} />
        ),
      )}
    </View>
  );
}

/** A recording in progress, with how long it has run. */
export function RecordingNow({ elapsedMs }: { elapsedMs: number }) {
  return (
    <View style={[s.chip, s.recording]} accessibilityLiveRegion="polite">
      <View style={s.dot} />
      <Text style={[s.chipText, s.recordingText]}>{`Recording ${voiceLength(elapsedMs)}`}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingTop: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 32, maxWidth: 260, paddingLeft: 5, paddingRight: 8, borderRadius: 16, borderWidth: 1, borderColor: Qa.line, backgroundColor: Qa.page },
  play: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: Qa.blue },
  open: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, paddingLeft: 4 },
  chipText: { color: Qa.ink, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  remove: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  recording: { borderColor: Qa.recordingLine, backgroundColor: Qa.recordingTint, paddingLeft: 10 },
  recordingText: { color: Qa.recordingText },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Qa.red },
});
