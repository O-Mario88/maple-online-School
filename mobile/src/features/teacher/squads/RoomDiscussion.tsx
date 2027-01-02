/** A squad's discussion as its teacher supervises it: every message, what is pinned, checked, corrected, held or removed, and what the teacher can do about each. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { WorkPages } from '@/features/learner/squad/WorkPages';
import { Icon } from '@/components/icon';
import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, IconTap, PageButton, PageCard, TextBox } from '@/features/learner/activity/parts';
import { CheckRow } from '@/features/teacher/marking/marking-parts';

import { NOTE_MAX } from './ModerationTab';
import { isMuted, MUTE_DAYS, type RoomMessage, shownThread } from './squad-room';
import { waiting, dayLabel } from './squads-page';
import { Badge, Quietly } from './squads-parts';
import type { RoomProps } from './SquadWorkspace';

const quietly = () => undefined;
const MESSAGE_MAX = 500;

/** What needs words before it is done. */
type Writing = 'correct' | 'remove' | 'escalate';
const WRITING: Readonly<Record<Writing, { readonly label: string; readonly box: string; readonly hint: string; readonly after: string }>> = {
  correct: { label: 'Save correction', box: 'Correction', hint: 'Write what is right and why.', after: 'The squad sees this under the message.' },
  remove: { label: 'Remove message', box: 'Private note', hint: 'Explain your decision...', after: 'The squad no longer sees the message. Moderators can still read it, and it can be restored.' },
  escalate: { label: 'Escalate', box: 'Private note', hint: 'Explain your decision...', after: 'Your school’s safeguarding lead is told and can read this. The message stays hidden until they decide.' },
};

function Actions({ s, room, m, onDone }: Pick<RoomProps, 's' | 'room'> & { m: RoomMessage; onDone: () => void }) {
  const [writing, setWriting] = useState<Writing | null>(null);
  const [words, setWords] = useState('');
  const { room: act } = s.actions;
  const run = (done: Promise<void>) => done.then(onDone).catch(quietly);
  const by = room.members.find((p) => (m.learner === undefined ? p.name === m.by.name : p.id === m.learner));
  if (writing) {
    const w = WRITING[writing];
    return (
      <View style={styles.actions}>
        <TextBox label={w.box} placeholder={w.hint} value={words} onChangeText={setWords} maxLength={NOTE_MAX} tall />
        <Text style={ui.quiet}>{w.after}</Text>
        <View style={ui.wrap}>
          <PageButton label={w.label} disabled={words.trim() === ''} onPress={() => run(act[writing](m.id, words.trim()))} />
          <PageButton look="quiet" label="Cancel" onPress={() => setWriting(null)} />
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.actions, styles.buttons]}>
      <PageButton look="quiet" icon="pin" label={m.pinned ? 'Unpin' : 'Pin'} onPress={() => run(act.pin(m.id, !m.pinned))} />
      {m.teacher ? null : (
        <>
          <PageButton look="quiet" icon="check" label={m.verified ? 'Not checked' : 'Mark as correct'} onPress={() => run(act.verify(m.id, !m.verified))} />
          <PageButton look="quiet" icon="edit" label="Correct a mistake" onPress={() => setWriting('correct')} />
          {by && !isMuted(by, s.view.today)
            ? MUTE_DAYS.map((d) => <PageButton key={d} look="quiet" icon="clock" label={d === 1 ? `Mute ${m.by.name} for 1 day` : `${d} days`} says={`Mute ${m.by.name} for ${d} ${d === 1 ? 'day' : 'days'}`} onPress={() => run(act.mute(by.id, d))} />)
            : null}
          <PageButton look="quiet" icon="flag" label="Escalate" onPress={() => setWriting('escalate')} />
        </>
      )}
      <PageButton look="quiet" icon="trash" label="Remove" onPress={() => setWriting('remove')} />
    </View>
  );
}

function Message({ s, squad, room, m }: RoomProps & { m: RoomMessage }) {
  const [open, setOpen] = useState(false);
  const item = waiting(s.view.cases).find((c) => c.squad === squad.id && c.thread.some((t) => t.id === m.id && t.reported));
  const removed = m.state === 'removed';
  return (
    <View style={[styles.message, m.state !== 'shown' && styles.held]}>
      <Face face={m.by.face} name={m.by.name} size={40} />
      <View style={[ui.grow, ui.stackTight]}>
        <View style={[ui.row, styles.head]}>
          <View style={[ui.wrap, ui.grow]}>
            <Text style={ui.strong}>{m.by.name}</Text>
            {m.teacher ? <Badge label="Teacher" bg={Maple.blueSelected} fg={Maple.navy} /> : null}
            <Text style={ui.quiet}>{`${dayLabel(m.day, s.view.today)} · ${m.time}`}</Text>
            {m.pinned && !removed ? <Badge label="Pinned" bg={Maple.blueSelected} fg={Maple.blueText} /> : null}
            {m.verified ? <Badge label="Checked: correct" bg={Maple.successSoft} fg={Maple.successText} /> : null}
            {m.state === 'held' ? <Badge label="Hidden until decided" /> : null}
            {removed ? <Badge label="Removed" /> : null}
          </View>
          {m.state === 'shown' ? <IconTap icon="more" label={`Actions for ${m.by.name}’s message at ${m.time}`} onPress={() => setOpen(!open)} /> : null}
        </View>
        <View style={m.state === 'shown' && styles.bubble}>
          <Text style={ui.text}>{m.text}</Text>
          {m.file ? (
            <View style={ui.row}>
              <Icon name="doc" size={18} color={Maple.errorText} />
              <Text style={ui.strong}>{m.file}</Text>
            </View>
          ) : null}
        </View>
        {m.pages ? <WorkPages pages={m.pages} by={m.by.name} /> : null}
        {m.correction ? (
          <View style={styles.correction}>
            <Text style={ui.label}>Teacher’s correction</Text>
            <Text style={ui.text}>{m.correction}</Text>
          </View>
        ) : null}
        {item ? (
          <View style={ui.row}>
            <PageButton look="quiet" icon="shield" label="Review this message" onPress={() => s.openCase(item.id)} />
          </View>
        ) : removed ? (
          <View style={ui.row}>
            <PageButton look="quiet" icon="undo" label="Restore message" onPress={() => s.actions.room.restore(m.id).catch(quietly)} />
          </View>
        ) : null}
        {open && m.state === 'shown' ? <Actions s={s} room={room} m={m} onDone={() => setOpen(false)} /> : null}
      </View>
    </View>
  );
}

const STANDING = { open: 'The squad can read and write.', paused: 'The chat is paused: the squad can read it but not write.', closed: 'The chat is closed. Learners can’t write until its set-up is done.' } as const;

export function RoomDiscussion(props: RoomProps) {
  const { s, squad, room } = props;
  const [text, setText] = useState('');
  const [pin, setPin] = useState(false);
  const words = text.trim();
  const post = () =>
    s.actions.room
      .post(words, pin)
      .then(() => {
        setText('');
        setPin(false);
      })
      .catch(quietly);
  return (
    <PageCard title="Discussion" icon="chat">
      <Quietly icon={squad.chat === 'open' ? 'eye' : 'lock'} says={`${STANDING[squad.chat]} You see every message, also the hidden ones.`} />
      <View style={ui.stack}>
        {shownThread(room.messages).map((m) => (
          <Message key={m.id} {...props} m={m} />
        ))}
        {room.messages.length === 0 ? <Text style={ui.text}>Nobody has written yet.</Text> : null}
      </View>
      {squad.chat === 'closed' ? null : (
        <View style={[ui.line, styles.write]}>
          <TextBox label="Write to the squad" placeholder="Ask a question or make an announcement" value={text} onChangeText={setText} maxLength={MESSAGE_MAX} tall />
          <CheckRow label="Pin it at the top" checked={pin} onChange={setPin} />
          <View style={ui.row}>
            <PageButton icon="send" label="Post" disabled={words === ''} onPress={post} />
          </View>
        </View>
      )}
    </PageCard>
  );
}

const styles = StyleSheet.create({
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, padding: Space.xs, borderRadius: Radii.control },
  head: { alignItems: 'flex-start' },
  held: { backgroundColor: Maple.goldTint },
  bubble: { gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  correction: { gap: Space.xxs, paddingLeft: Space.sm, borderLeftWidth: 3, borderLeftColor: Maple.blue },
  actions: { gap: Space.xs, paddingTop: Space.xs },
  buttons: { flexDirection: 'row', flexWrap: 'wrap' },
  write: { gap: Space.sm, paddingTop: Space.md },
});
