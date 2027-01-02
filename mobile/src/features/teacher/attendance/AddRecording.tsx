/**
 * The box a class gets its recording in: the teacher picks one of their recordings saved on Maple, or uploads the
 * video, which joins them (Edwin, 2 January 2027, in place of typing a web address).
 */
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Loading, ProgressBar, SearchField, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii } from '@/constants/maple';
import { ChalkThumb } from '@/features/learner/lessons/LessonParts';
import { pickFiles } from '@/features/learner/exams/apply/documentFiles';
import { shortDate } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

import { type SavedRecording, useRecordingActions, useSavedRecordings } from './recordings-api';

const FILMS = ['video/mp4', 'video/quicktime'];
/** A search is worth its room once the list is longer than a screen. */
const SEARCH_FROM = 6;
const THUMB = { width: 104, height: 60 };

/** "Thu 31 Dec", kept on one line. */
const heldOn = (at: string) => shortDate(new Date(at), new Date()).replace(/ /g, '\u00a0');

/** The recordings whose lesson, class or subject has every word typed. */
export function matching(all: readonly SavedRecording[], words: string): SavedRecording[] {
  const asked = words.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((r) => asked.every((w) => `${r.title} ${r.class} ${r.subject}`.toLowerCase().includes(w)));
}

function SavedRow({ r, on, onPress }: { r: SavedRecording; on: boolean; onPress: () => void }) {
  return (
    <Pressable style={[s.row, on && s.rowOn]} onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${r.title}, ${r.class}, ${heldOn(r.held_at)}`}>
      <View style={THUMB}>
        <ChalkThumb l={{ title: r.title, seconds: r.seconds, watched: 0, board: '' }} height={THUMB.height} />
        <View style={s.play}>
          <Icon name="playFill" size={18} color={Maple.surface} />
        </View>
      </View>
      <View style={s.words}>
        <Text style={s.title} numberOfLines={2}>
          {r.title}
        </Text>
        <Text style={s.facts} numberOfLines={2}>{`${r.class} • ${heldOn(r.held_at)}`}</Text>
      </View>
      <View style={[s.ring, on && s.ringOn]}>{on ? <Icon name="tick" size={12} color={Maple.surface} /> : null}</View>
    </Pressable>
  );
}

interface Sending {
  name: string;
  share: number;
}

export function AddRecording({ lesson, visible, onClose }: { lesson: number; visible: boolean; onClose: () => void }) {
  const saved = useSavedRecordings(lesson, visible);
  const act = useRecordingActions(lesson);
  const [words, setWords] = useState('');
  const [chosen, setChosen] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState<Sending | null>(null);
  const stop = useRef<AbortController | null>(null);

  const all = saved.data?.recordings ?? [];
  const shown = matching(all, words);
  const done = () => {
    setChosen(null);
    setWords('');
    toast('The recording is with the class. Learners can watch it from the lesson.');
    onClose();
  };
  const tried = async (work: () => Promise<void>) => {
    setProblem(null);
    try {
      await work();
      done();
    } catch (e) {
      if (!stop.current?.signal.aborted) setProblem(e instanceof Error ? e.message : 'Could not add the recording. Please try again.');
    }
  };
  const upload = async () => {
    const [film] = await pickFiles(false, FILMS);
    if (!film) return;
    const calling = new AbortController();
    stop.current = calling;
    setSending({ name: film.name, share: 0 });
    await tried(() => act.upload(film, { signal: calling.signal, onProgress: (share) => setSending({ name: film.name, share }) }));
    setSending(null);
    stop.current = null;
  };
  const close = () => (sending ? toast('The video is still uploading. Choose Stop first if you want to leave it.') : onClose());

  return (
    <Sheet visible={visible} title="Add a recording" onClose={close}>
      {sending ? (
        <View style={s.sending}>
          {sending.share < 1 ? <ProgressBar label={`Uploading ${sending.name}`} value={sending.share} /> : <Loading label="Maple is reading the video" />}
          <Type role="bodySecondary">Keep this page open until the video has gone. It then joins your saved recordings.</Type>
          <Button label="Stop" variant="secondary" onPress={() => stop.current?.abort()} />
        </View>
      ) : (
        <>
          <Type role="bodySecondary">Choose the recording of this class, or upload its video from this device.</Type>
          {saved.data && !saved.data.uploads ? null : <Button label="Upload a video" icon="upload" variant="secondary" onPress={upload} />}
          {problem ? <ErrorText message={problem} /> : null}
          <Text style={s.heading} accessibilityRole="header">
            Your saved recordings
          </Text>
          {all.length >= SEARCH_FROM ? <SearchField label="Search your recordings" placeholder="Search by lesson or class" value={words} onChangeText={setWords} /> : null}
          {saved.isError ? <ErrorText message="Could not load your saved recordings. Close this box and try again." /> : null}
          {saved.isPending ? <Loading label="Loading your saved recordings" /> : null}
          {saved.data && !shown.length ? (
            <Type role="bodySecondary">{all.length ? 'No recording matches those words.' : 'None yet. The video of a class you upload stays here, ready for your other classes.'}</Type>
          ) : null}
          <View accessibilityRole="radiogroup" style={s.list}>
            {shown.map((r) => (
              <SavedRow key={r.id} r={r} on={chosen === r.id} onPress={() => setChosen(r.id)} />
            ))}
          </View>
          {all.length ? <Button label="Add Recording" disabled={chosen === null} onPress={() => (chosen === null ? undefined : tried(() => act.choose(chosen)))} /> : null}
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  sending: { gap: 12 },
  heading: { marginTop: 6, fontSize: 14, fontWeight: '700', color: Maple.navy },
  list: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  rowOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  play: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingBottom: 16 },
  words: { flexGrow: 1, flexShrink: 1, gap: 2 },
  title: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: Maple.navy },
  facts: { fontSize: 12.5, lineHeight: 17, color: Maple.secondary },
  ring: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1.5, borderColor: Maple.blueLine },
  ringOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
});
