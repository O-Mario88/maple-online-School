/**
 * The questions a teacher put at moments of a lesson's video, under the player. Each opens when the video reaches it
 * and stays until the learner answers or leaves it. The video never stops for one by itself: it pauses when the
 * learner starts to write. The teacher's note comes from the API only with the learner's own answer, which is not
 * marked. Everything here is text, with what is being said at that moment, for a learner who can't hear or play it.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Field, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { toast } from '@/lib/toast';

import { clock, type LessonPrompt } from './lesson-data';
import { Panel, PanelTitle } from './LessonParts';

const MAX_REPLY = 1000;
export const PROMPT_KINDS: Readonly<Record<LessonPrompt['kind'], string>> = {
  predict: 'What comes next?',
  pause: 'Pause and think',
  compare: 'Compare your answer',
  takeaway: 'What will you take away?',
};

type Answer = (id: number, text: string, skipped: boolean) => Promise<LessonPrompt>;

interface WatchPromptsProps {
  prompts: readonly LessonPrompt[];
  /** Where the video is, in seconds. */
  pos: number;
  /** The learner has started to write. */
  onWrite: () => void;
  answer: Answer;
}

/** The question waiting for the learner. */
function Asked({ prompt, onWrite, answer }: { prompt: LessonPrompt; onWrite: () => void; answer: (text: string, skipped: boolean) => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = (words: string, skipped: boolean) => {
    setBusy(true);
    answer(words, skipped)
      .catch((e: unknown) => toast(e instanceof Error ? e.message : "Couldn't keep your answer. Please try again."))
      .finally(() => setBusy(false));
  };
  return (
    <View style={styles.asked} accessibilityLiveRegion="polite">
      <Type role="cardTitle">{PROMPT_KINDS[prompt.kind]}</Type>
      <Type role="meta">{prompt.caption ? `At ${clock(prompt.at)}: “${prompt.caption}”` : `At ${clock(prompt.at)}`}</Type>
      <Field
        label={prompt.prompt}
        hint="Only you, your teacher and your school's leaders read this. It isn't marked."
        value={text}
        onChangeText={setText}
        onFocus={onWrite}
        multiline
        maxLength={MAX_REPLY}
      />
      <View style={styles.actions}>
        <Button label="Keep My Answer" compact disabled={busy || !text.trim()} onPress={() => send(text.trim(), false)} />
        {prompt.reply ? null : <Button label="Leave It" variant="ghost" compact disabled={busy} onPress={() => send('', true)} />}
      </View>
    </View>
  );
}

/** One the learner has answered, with the teacher's note beside it, or left. */
function Met({ prompt, onAnswer }: { prompt: LessonPrompt; onAnswer: () => void }) {
  return (
    <View style={styles.met}>
      <Type role="meta">{`${clock(prompt.at)} · ${PROMPT_KINDS[prompt.kind]}`}</Type>
      <Type role="label">{prompt.prompt}</Type>
      {prompt.reply?.skipped ? (
        <View style={styles.actions}>
          <Button label="Answer" accessibilityLabel={`Answer: ${prompt.prompt}`} variant="secondary" compact onPress={onAnswer} />
        </View>
      ) : (
        <Type role="body">{prompt.reply?.text ?? ''}</Type>
      )}
      {prompt.note ? (
        <View style={styles.note}>
          <Type role="label">Your teacher</Type>
          <Type role="body">{prompt.note}</Type>
        </View>
      ) : null}
    </View>
  );
}

function waiting(prompts: readonly LessonPrompt[], reached: number): string | null {
  const next = prompts.find((p) => !p.reply && p.at > reached);
  if (!next) return null;
  if (prompts.some((p) => p.reply || p.at <= reached)) return `The next question comes at ${clock(next.at)}.`;
  const count = prompts.length === 1 ? 'a question' : `${prompts.length} questions`;
  return `Your teacher put ${count} in this video. ${prompts.length === 1 ? 'It' : 'The first'} comes at ${clock(next.at)}.`;
}

export function WatchPrompts({ prompts, pos, onWrite, answer }: WatchPromptsProps) {
  // The furthest the video has been, so winding back doesn't take a question away from someone answering it.
  const [reached, setReached] = useState(pos);
  const [kept, setKept] = useState<Readonly<Record<number, LessonPrompt>>>({});
  const [again, setAgain] = useState<number | null>(null);
  if (pos > reached) setReached(pos);
  if (prompts.length === 0) return null;

  const all = prompts.map((p) => kept[p.id] ?? p);
  const asked = all.find((p) => p.id === again) ?? all.find((p) => !p.reply && p.at <= reached);
  const met = all.filter((p) => p.reply && p.id !== asked?.id);
  const line = asked ? null : waiting(all, reached);
  const keep = async (id: number, text: string, skipped: boolean) => {
    const now = await answer(id, text, skipped);
    setKept((k) => ({ ...k, [id]: now }));
    setAgain(null);
  };
  return (
    <Panel>
      <PanelTitle icon="bulb" title="Think as you watch" />
      {asked ? <Asked key={asked.id} prompt={asked} onWrite={onWrite} answer={(text, skipped) => keep(asked.id, text, skipped)} /> : null}
      {line ? <Type role="bodySecondary">{line}</Type> : null}
      {met.map((p) => (
        <Met key={p.id} prompt={p} onAnswer={() => setAgain(p.id)} />
      ))}
    </Panel>
  );
}

const styles = StyleSheet.create({
  asked: { backgroundColor: Maple.subtle, borderRadius: Radii.card, padding: Space.lg, gap: Space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  met: { gap: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border, paddingTop: Space.md },
  note: { backgroundColor: Maple.blueSoft, borderRadius: Radii.control, padding: Space.md, gap: Space.xxs, marginTop: Space.xs },
});
