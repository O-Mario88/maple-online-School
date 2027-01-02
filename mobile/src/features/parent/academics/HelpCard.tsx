/**
 * How to help, on the parent's Academics page (Edwin approved it on 30 December 2026, and "I have seen this" and what
 * improved on 2 January 2027): what the child's teachers set, one practical thing to do at home for each, and what marked
 * work shows afterwards. A parent's word never marks the work.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { Card, CardHead, Pill } from '@/features/portal/PortalParts';
import { BODY, LINE, NAVY } from '@/features/portal/tokens';
import { Drawer, ProblemContext } from '@/features/teacher/marking/marking-parts';
import { MomentBox } from '@/features/teacher/squads/MomentBox';
import { momentIso } from '@/features/teacher/squads/squad-sessions';
import { schoolDay } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

import { type HelpAction, type HelpWords, useHelpAction, useStudyHelp } from './help-api';
import { type Better, betterOf, firstHelpTime, HELP_NOTE_MAX, HELP_SHOWN, type HelpItem, helpItems, isAhead } from './help-data';

type Send = (rec: number, action: HelpAction, body?: HelpWords) => Promise<void>;
type Open = { readonly box: 'time' | 'ask'; readonly item: HelpItem } | null;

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
      <Drawer visible title="Set a reminder" subtitle={`${item.subject}: ${item.topic}`} onClose={onClose} footer={<PageButton label="Save this time" disabled={!isAhead(time, now)} onPress={save} />}>
        <Text style={styles.action}>{item.action}</Text>
        <MomentBox label="Day and time" value={time} min={schoolDay(now)} onChange={setTime} />
        <Text style={styles.small}>Maple reminds you then.</Text>
      </Drawer>
    </ProblemContext>
  );
}

function AskBox({ item, send, onClose }: { item: HelpItem; send: Send; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const ask = () =>
    send(item.id, 'request_help', { note: note.trim() })
      .then(() => {
        toast('The teacher has been told.');
        onClose();
      })
      .catch((e: unknown) => setProblem(problemOf(e)));
  return (
    <ProblemContext value={problem}>
      <Drawer visible title="Ask the teacher" subtitle={`${item.subject}: ${item.topic}`} onClose={onClose} footer={<PageButton label="Ask the teacher" disabled={!note.trim()} onPress={ask} />}>
        <TextBox label="What do you need help with?" value={note} onChangeText={setNote} maxLength={HELP_NOTE_MAX} tall />
      </Drawer>
    </ProblemContext>
  );
}

const Ticked = ({ words }: { words: string }) => (
  <View style={styles.done}>
    <Icon name="check" size={18} color={Maple.successText} />
    <Text style={styles.doneText}>{words}</Text>
  </View>
);

interface ItemProps {
  readonly item: HelpItem;
  readonly child: string;
  readonly wide: boolean;
  readonly send: Send;
  readonly onOpen: (o: Open) => void;
}

/** Seen first, then helped: the button asks for the next of the two, and neither marks the work. */
function ItemCard({ item, child, wide, send, onOpen }: ItemProps) {
  const about = `: ${item.subject}, ${item.topic}`;
  const say = (action: 'seen' | 'tried') => send(item.id, action).catch((e: unknown) => toast(problemOf(e)));
  return (
    <Card style={[styles.card, wide && styles.apart]}>
      <CardHead title={`Helping ${child} with ${item.subject}`} subtitle={item.topic} />
      <View style={wide ? styles.sides : styles.stack}>
        <View style={[styles.stack, wide && styles.words]}>
          <Text style={styles.action}>{item.says}</Text>
          <Text style={styles.action}>{item.action}</Text>
        </View>
        <View style={wide && styles.facts}>
          {item.facts.map((f, i) => (
            <View key={f.label} style={[styles.fact, i > 0 || !wide ? styles.ruled : styles.top]}>
              <Text style={styles.action}>{f.label}</Text>
              <Text style={styles.title}>{f.value}</Text>
            </View>
          ))}
        </View>
      </View>
      {item.done ? <Ticked words={`You helped with this on ${item.done}`} /> : item.seen ? <Ticked words={`You saw this on ${item.seen}`} /> : null}
      <View style={wide ? styles.buttons : styles.stack}>
        {item.done ? null : item.seen ? (
          <PageButton icon="check" label="We did this" says={`We did this${about}`} block={!wide} onPress={() => say('tried')} />
        ) : (
          <PageButton label="I have seen this" says={`I have seen this${about}`} block={!wide} onPress={() => say('seen')} />
        )}
        <View style={styles.buttons}>
          {item.done || item.finished ? null : (
            <View style={!wide && styles.half}>
              <PageButton look="quiet" label={item.planned ?? 'Set a reminder'} says={item.planned ? `Change the reminder, ${item.planned}${about}` : `Set a reminder${about}`} block={!wide} onPress={() => onOpen({ box: 'time', item })} />
            </View>
          )}
          <View style={!wide && styles.half}>
            <PageButton look="quiet" label="Ask the teacher" says={`Ask the teacher${about}`} block={!wide} onPress={() => onOpen({ box: 'ask', item })} />
          </View>
        </View>
      </View>
      {item.done ? null : <Text style={styles.small}>{`${item.seen ? 'This tells the teacher you helped.' : 'This tells the teacher you know.'} It doesn’t mark ${child}’s work as done.`}</Text>}
    </Card>
  );
}

function BetterCard({ title, says, wide }: Better & { wide: boolean }) {
  return (
    <Card style={[styles.better, wide && styles.apart]}>
      <View style={styles.more}>
        <Pill label="Improved" tone="green" />
      </View>
      <Text style={styles.betterTitle}>{title}</Text>
      <Text style={styles.action}>{says}</Text>
    </Card>
  );
}

export function HelpCard({ child }: { child: { readonly learnerId: number; readonly name: string } }) {
  const { wide } = useShell();
  const [now] = useState(() => new Date());
  const [open, setOpen] = useState<Open>(null);
  const [all, setAll] = useState(false);
  const query = useStudyHelp(child.learnerId);
  const send = useHelpAction(child.learnerId);
  const first = child.name.trim().split(/\s+/)[0] || 'Your child';
  if (query.isError) {
    return (
      <Card style={[styles.card, wide && styles.apart]}>
        <CardHead title={`How you can help ${first}`} />
        <Text style={styles.action}>{query.error.message}</Text>
        <View style={styles.buttons}>
          <PageButton look="quiet" label="Try again" onPress={() => void query.refetch()} />
        </View>
      </Card>
    );
  }
  const items = helpItems(query.data?.results ?? [], first, now);
  const shown = all ? items : items.slice(0, HELP_SHOWN);
  const close = () => setOpen(null);
  return (
    <>
      {shown.map((item) => (
        <ItemCard key={item.id} item={item} child={first} wide={wide} send={send} onOpen={setOpen} />
      ))}
      {shown.length < items.length ? (
        <View style={[styles.more, wide && styles.apart]}>
          <PageButton look="quiet" label={`Show ${items.length - shown.length} more`} onPress={() => setAll(true)} />
        </View>
      ) : null}
      {(query.data?.improved ?? []).map((b) => (
        <BetterCard key={`${b.subject}:${b.skill}:${b.checked_on}`} {...betterOf(b, first, now)} wide={wide} />
      ))}
      {open?.box === 'time' ? <TimeBox item={open.item} send={send} onClose={close} /> : null}
      {open?.box === 'ask' ? <AskBox item={open.item} send={send} onClose={close} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  // A phone's page spaces its own cards.
  apart: { marginBottom: 20 },
  stack: { gap: 10 },
  sides: { flexDirection: 'row', alignItems: 'flex-start', gap: 40 },
  words: { flex: 1, minWidth: 0 },
  facts: { width: 320 },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10 },
  ruled: { borderTopWidth: 1, borderTopColor: LINE },
  top: { paddingTop: 0 },
  title: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: NAVY, flexShrink: 0 },
  action: { fontSize: 15, lineHeight: 22, color: NAVY, flexShrink: 1 },
  small: { fontSize: 14, lineHeight: 20, color: BODY },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 140 },
  done: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  doneText: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: Maple.successText, flexShrink: 1 },
  more: { alignSelf: 'flex-start' },
  better: { gap: 6 },
  betterTitle: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: NAVY },
});
