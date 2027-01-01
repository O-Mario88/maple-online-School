/** The viva: the learner explains their work aloud, listens back, and records again until they are happy with it. */
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { type Recording, useVoiceNote } from '@/features/network/qa/use-voice-note';
import { forgetFile } from '@/lib/files/forget-file';
import { useSound } from '@/lib/media/use-sound';

import type { Workspace } from '../useWorkspace';
import { card } from '../work-style';
import { WorkButton } from '../WorkButton';
import { clockText, type WorkUpload } from '../workspace';
import { useUploadAddress } from './uploads';

const FILE = Platform.OS === 'web' ? { name: 'Viva.webm', type: 'audio/webm' } : { name: 'Viva.m4a', type: 'audio/mp4' };
const SECOND = 1000;

/** Plays a recording, with how far through it is. */
export function VivaPlayer({ upload, s }: { upload: WorkUpload; s: Workspace }) {
  const { data, isError, refetch } = useUploadAddress(s, upload);
  if (isError) return <WorkButton label="The recording did not load. Try again" look="small" onPress={() => void refetch()} />;
  if (!data) return <Text style={card.quiet}>Loading your recording…</Text>;
  return <Player uri={data} seconds={upload.duration_secs} />;
}

function Player({ uri, seconds }: { uri: string; seconds: number }) {
  const { status, toggle } = useSound(uri, seconds);
  const through = seconds > 0 ? Math.min(1, status.currentTime / seconds) : 0;
  return (
    <View style={styles.player}>
      <Pressable style={styles.play} onPress={toggle} accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause your recording' : 'Play your recording'}>
        <Icon name={status.playing ? 'pause' : 'playFill'} size={16} color={Maple.white} />
      </Pressable>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${through * 100}%` }]} />
      </View>
      <Text style={card.text}>{`${clockText(status.currentTime)} / ${clockText(seconds)}`}</Text>
    </View>
  );
}

export function VivaPane({ s }: { s: Workspace }) {
  const { viva, editable } = s.work;
  const voice = useVoiceNote();
  const [keeping, setKeeping] = useState(false);
  const { unsent, keep, hold } = s.voice;
  const made = s.work.uploads.find((u) => u.kind === 'voice');
  const elapsed = voice.elapsedMs / SECOND;

  const send = async (recording: Recording) => {
    setKeeping(true);
    const sent = await s.add('voice', [{ uri: recording.uri, ...FILE }], recording.durationMs / SECOND);
    keep(sent ? null : recording);
    if (sent) forgetFile(recording.uri);
    setKeeping(false);
  };
  const finish = async () => {
    setKeeping(true);
    const recording = await voice.stop();
    if (recording) await send(recording);
    setKeeping(false);
  };
  const letGo = () => {
    if (unsent) forgetFile(unsent.uri);
    keep(null);
  };
  const startAgain = async () => {
    if (await voice.start()) letGo();
  };
  const { recording } = voice;
  useEffect(() => {
    hold(recording);
    return () => hold(false);
  }, [recording, hold]);
  // It stops itself at the longest the teacher asked for.
  const latest = useRef(finish);
  useEffect(() => {
    latest.current = finish;
  });
  const full = voice.recording && elapsed >= viva.max_seconds;
  useEffect(() => {
    if (full) void latest.current();
  }, [full]);

  const limit = `Up to ${viva.max_seconds} seconds. You can listen back and record again before you submit.`;
  const waiting = unsent ? 'It is not sent yet. Check your connection, then try again before you leave this page.' : limit;
  const said = voice.paused ? 'Paused. Carry on when you are ready, or press Stop to keep what you have.' : voice.recording ? 'Recording. Press Stop when you finish.' : waiting;

  return (
    <View style={styles.pane}>
      <View style={[styles.stage, voice.recording && styles.stageOn]}>
        <View style={[styles.mic, voice.recording && styles.micOn]}>
          <Icon name="mic" size={30} color={voice.recording ? Maple.white : Maple.blue} />
        </View>
        <Text style={styles.clock} accessibilityLiveRegion="polite">
          {voice.recording ? `${clockText(elapsed)} / ${clockText(viva.max_seconds)}` : made || unsent ? 'Your viva is recorded' : 'Explain your work aloud'}
        </Text>
        <Text style={[card.text, styles.centre]}>{said}</Text>
        {editable && voice.recording ? (
          <View style={styles.controls}>
            <WorkButton label={voice.paused ? 'Carry on' : 'Pause'} icon={voice.paused ? 'mic' : 'pause'} look="quiet" onPress={voice.paused ? voice.resume : voice.pause} />
            <WorkButton label="Stop" icon="stop" onPress={() => void finish()} />
          </View>
        ) : null}
        {editable && !voice.recording ? <WorkButton label={made || unsent ? 'Record again' : 'Start recording'} icon="mic" busy={keeping} onPress={() => void startAgain()} /> : null}
        {unsent && !voice.recording ? <WorkButton label="Not sent. Try again" icon="sync" look="small" busy={keeping} onPress={() => void send(unsent)} /> : null}
        {made && !unsent && !voice.recording ? <VivaPlayer upload={made} s={s} /> : null}
        {(made || unsent) && editable && !voice.recording ? <WorkButton label="Remove recording" icon="trash" look="small" onPress={unsent ? letGo : () => void (made && s.remove(made.id))} /> : null}
      </View>
      {viva.tips.length > 0 ? (
        <View style={card.note}>
          <Text style={card.name}>What to say</Text>
          {viva.tips.map((t) => (
            <Text key={t} style={card.text}>{`•  ${t}`}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { gap: Space.md, padding: Space.sm },
  stage: { alignItems: 'center', gap: Space.sm, padding: Space.lg, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle },
  stageOn: { borderColor: Maple.error },
  mic: { width: 68, height: 68, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Maple.blueSelected },
  micOn: { backgroundColor: Maple.error },
  clock: { ...TypeScale.cardTitle, color: Maple.navy, fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Space.sm },
  centre: { textAlign: 'center' },
  player: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, width: '100%', maxWidth: 420 },
  play: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Maple.blue },
  track: { flex: 1, height: 6, borderRadius: Radii.pill, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: Maple.blue },
});
