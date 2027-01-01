/**
 * "How you can help" on the parent's Academics page (Edwin approved it on 30 December 2026): what the child's teachers
 * set, and one practical thing to do at home for each. A parent's word never marks the work.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { Card, CardHead } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY } from '@/features/portal/tokens';
import { Drawer, ProblemContext, SelectBox } from '@/features/teacher/marking/marking-parts';
import { MomentBox } from '@/features/teacher/squads/MomentBox';
import { momentIso } from '@/features/teacher/squads/squad-sessions';
import { schoolDay } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

import { type HelpAction, type HelpWords, useHelpAction, useStudyHelp } from './help-api';
import { firstHelpTime, HELP_NOTE_MAX, HELP_SHOWN, type HelpItem, helpItems, isAhead } from './help-data';

type Send = (rec: number, action: HelpAction, body?: HelpWords) => Promise<void>;
type Open = { readonly box: 'time'; readonly item: HelpItem } | { readonly box: 'ask' } | null;

const problemOf = (e: unknown): string => (e instanceof Error ? e.message : 'Could not send that. Try again.');

function TimeBox({ item, send, onClose }: { item: HelpItem; send: Send; onClose: () => void }) {
  const [now] = useState(() => new Date());
  const [time, setTime] = useState(() => firstHelpTime(now));
  const [problem, setProblem] = useState<string | null>(null);
  const save = () =>
    send(item.id, 'schedule', { scheduled_for: momentIso(time) })
      .then(onClose)
      .catch((e: unknown) => setProblem(problemOf(e)));
  return (
    <ProblemContext value={problem}>
      <Drawer visible title="Choose a time" subtitle={item.title} onClose={onClose} footer={<PageButton label="Save this time" disabled={!isAhead(time, now)} onPress={save} />}>
        <Text style={styles.action}>{item.action}</Text>
        <MomentBox label="Day and time" value={time} min={schoolDay(now)} onChange={setTime} />
        <Text style={styles.facts}>Maple reminds you then.</Text>
      </Drawer>
    </ProblemContext>
  );
}

function AskBox({ items, send, onClose }: { items: readonly HelpItem[]; send: Send; onClose: () => void }) {
  const [task, setTask] = useState(String(items[0].id));
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const ask = () =>
    send(Number(task), 'request_help', { note: note.trim() })
      .then(() => {
        toast('The teacher has been told.');
        onClose();
      })
      .catch((e: unknown) => setProblem(problemOf(e)));
  return (
    <ProblemContext value={problem}>
      <Drawer visible title="Ask the teacher for help" onClose={onClose} footer={<PageButton label="Ask the teacher" disabled={!note.trim()} onPress={ask} />}>
        {items.length > 1 ? <SelectBox showLabel label="Which task" value={task} options={items.map((i) => ({ key: String(i.id), label: `${i.title}, ${i.set}` }))} onChange={setTask} /> : <Text style={styles.title}>{items[0].title}</Text>}
        <TextBox label="What do you need help with?" value={note} onChangeText={setNote} maxLength={HELP_NOTE_MAX} tall />
      </Drawer>
    </ProblemContext>
  );
}

function Row({ item, onTime, onDone }: { item: HelpItem; onTime: () => void; onDone: () => Promise<void> }) {
  return (
    <View style={styles.row}>
      <View style={styles.words}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.action}>{item.action}</Text>
        <Text style={styles.facts}>{item.facts}</Text>
      </View>
      {item.done ? (
        <View style={styles.done}>
          <Icon name="check" size={18} color={Maple.successText} />
          <Text style={styles.doneText}>{`You did this on ${item.done}`}</Text>
        </View>
      ) : (
        <View style={styles.buttons}>
          <PageButton look="quiet" icon="calendar" label={item.planned ?? 'Choose a time'} says={item.planned ? `Change the time, ${item.planned}: ${item.title}` : `Choose a time: ${item.title}`} onPress={onTime} />
          <PageButton icon="check" label="We did this" says={`We did this: ${item.title}`} onPress={onDone} />
        </View>
      )}
    </View>
  );
}

export function HelpCard({ child }: { child: { readonly learnerId: number; readonly name: string } }) {
  const [now] = useState(() => new Date());
  const [open, setOpen] = useState<Open>(null);
  const [all, setAll] = useState(false);
  const query = useStudyHelp(child.learnerId);
  const send = useHelpAction(child.learnerId);
  const first = child.name.trim().split(/\s+/)[0] || 'your child';
  if (query.isError) {
    return (
      <Card style={styles.card}>
        <CardHead title={`How you can help ${first} this week`} />
        <Text style={styles.action}>{query.error.message}</Text>
        <View style={styles.buttons}>
          <PageButton look="quiet" label="Try again" onPress={() => void query.refetch()} />
        </View>
      </Card>
    );
  }
  const items = helpItems(query.data ?? [], now);
  if (items.length === 0) return null;
  const shown = all ? items : items.slice(0, HELP_SHOWN);
  const did = (item: HelpItem) => send(item.id, 'tried').catch((e: unknown) => toast(problemOf(e)));
  const close = () => setOpen(null);
  return (
    <Card style={styles.card}>
      <CardHead title={`How you can help ${first} this week`} subtitle={`From ${first}’s teachers. You don’t need to know the subject.`} />
      {shown.map((item) => (
        <Row key={item.id} item={item} onTime={() => setOpen({ box: 'time', item })} onDone={() => did(item)} />
      ))}
      {shown.length < items.length ? (
        <Tap onPress={() => setAll(true)} style={styles.more}>
          <Text style={styles.link}>{`Show ${items.length - shown.length} more`}</Text>
        </Tap>
      ) : null}
      <View style={styles.foot}>
        <Text style={styles.facts}>“We did this” tells the teacher you helped. It doesn’t mark the work.</Text>
        <Tap onPress={() => setOpen({ box: 'ask' })}>
          <Text style={styles.link}>Ask the teacher for help</Text>
        </Tap>
      </View>
      {open?.box === 'time' ? <TimeBox item={open.item} send={send} onClose={close} /> : null}
      {open?.box === 'ask' ? <AskBox items={items} send={send} onClose={close} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12, marginBottom: 20 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16, borderWidth: 1, borderColor: LINE, borderRadius: 12, padding: 14 },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 220, gap: 4 },
  title: { fontSize: 15, fontWeight: '700', color: NAVY },
  action: { fontSize: 15, lineHeight: 22, color: NAVY },
  facts: { fontSize: 14, lineHeight: 20, color: BODY },
  // Shrinks to the card on a phone, so the second button goes under the first where both don't fit.
  buttons: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, maxWidth: '100%', gap: 10 },
  done: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  doneText: { fontSize: 14, fontWeight: '600', color: Maple.successText },
  foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6 },
  more: { alignSelf: 'flex-start' },
  link: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: BLUE },
});
