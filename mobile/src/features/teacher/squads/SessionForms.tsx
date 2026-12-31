/**
 * The pop-outs of "Planned sessions" (Edwin approved them on 30 December 2026): plan a session, move it, cancel it and
 * close it with a summary. A call is a Microsoft Teams meeting the teacher made; its question can always be answered in
 * writing.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { CheckRow, Drawer, Facts, SelectBox } from '@/features/teacher/marking/marking-parts';
import { useWindowDimensions } from '@/lib/window-size';

import { MomentBox } from './MomentBox';
import { closesUsually, firstMoment, LINK_MAX, type Moment, momentLabel, newSessionProblem, type NewSession, NEXT_MAX, type PlannedSession, QUESTION_MAX, SESSION_MINUTES, type SessionTimes, skillsOf, timesProblem, USUAL_MINUTES } from './squad-sessions';
import { squadOf } from './squads-page';
import type { SquadsPageState } from './useSquadsPage';

const quietly = () => undefined;
/** The server's word for a time at which some of the squad have a class or another session. */
const CLASH = 'session_clash';
const isClash = (e: unknown): boolean => (e as { code?: string } | null)?.code === CLASH;
const LEAST = 'least';
/** Two boxes stand side by side from this width. */
const PAIR = 480;

interface FormProps {
  readonly s: SquadsPageState;
  readonly onClose: () => void;
}
interface OneProps extends FormProps {
  readonly session: PlannedSession;
}

function Pair({ children }: { children: readonly [React.ReactNode, React.ReactNode] }) {
  const { width } = useWindowDimensions();
  const two = width > PAIR;
  return (
    <View style={two ? styles.pair : ui.stack}>
      <View style={two && styles.half}>{children[0]}</View>
      <View style={two && styles.half}>{children[1]}</View>
    </View>
  );
}

const Note = ({ says }: { says: string }) => (
  <View style={styles.note}>
    <Text style={styles.noteText}>{says}</Text>
  </View>
);

/** A pop-out's one button, across its foot as drawn. */
const Wide = (p: { label: string; disabled: boolean; onPress: () => Promise<void> }) => (
  <View style={ui.grow}>
    <PageButton block {...p} />
  </View>
);

/** Its length as a choice, with the one it has where that is none of the usual. */
const lengths = (now: number) => [...new Set([...SESSION_MINUTES, now])].toSorted((a, b) => a - b).map((n) => ({ key: String(n), label: `${n} minutes` }));

const Length = ({ minutes, onChange }: { minutes: number; onChange: (to: number) => void }) => <SelectBox showLabel label="How long" value={String(minutes)} options={lengths(minutes)} onChange={(n) => onChange(Number(n))} />;

export function PlanSession({ s, squad: first, onClose }: FormProps & { squad: string | null }) {
  const { squads, roster, today } = s.view;
  const [now] = useState(() => s.view.now ?? new Date());
  const [draft, setDraft] = useState<NewSession>(() => {
    const squad = squadOf(squads, first ?? '') ?? squads.find((q) => q.chat === 'open') ?? squads[0];
    const start = firstMoment(now);
    return { squad: squad?.id ?? '', skill: squad?.topic ?? '', question: '', start, minutes: USUAL_MINUTES, closes: closesUsually(start), call: false, link: '', lobby: false, leader: '' };
  });
  /** The day answers close follows the session until the teacher chooses it. */
  const [ownClose, setOwnClose] = useState(false);
  const [anyway, setAnyway] = useState(false);
  const set = (change: Partial<NewSession>) => {
    setAnyway(false);
    setDraft((d) => ({ ...d, ...change }));
  };
  const squad = squadOf(squads, draft.squad);
  const problem = newSessionProblem(draft, squad?.chat, now);
  const setStart = (start: Moment) => set({ start, ...(ownClose ? {} : { closes: closesUsually(start) }) });
  const plan = () =>
    s.actions
      .planSession(draft, anyway)
      .then(onClose)
      .catch((e: unknown) => setAnyway(isClash(e)));
  return (
    <Drawer visible title="Plan a squad session" onClose={onClose} footer={<Wide label={anyway ? 'Plan it anyway' : 'Plan session'} disabled={problem !== ''} onPress={plan} />}>
      <Pair>
        <SelectBox showLabel label="Squad" value={draft.squad} options={squads.map((q) => ({ key: q.id, label: q.name }))} onChange={(id) => set({ squad: id, skill: squadOf(squads, id)?.topic ?? '', leader: '' })} />
        <SelectBox showLabel label="Skill" value={draft.skill} options={skillsOf(squad?.topic ?? '', roster.topics).map((k) => ({ key: k, label: k }))} onChange={(skill) => set({ skill })} />
      </Pair>
      <TextBox label="Question to answer" value={draft.question} onChangeText={(question) => set({ question })} maxLength={QUESTION_MAX} tall />
      <Pair>
        <MomentBox label="Day and time" value={draft.start} min={today} onChange={setStart} />
        <Length minutes={draft.minutes} onChange={(minutes) => set({ minutes })} />
      </Pair>
      <View style={styles.ways} accessibilityRole="radiogroup" accessibilityLabel="How it is held">
        <CheckRow radio label="In the squad’s chat" checked={!draft.call} onChange={() => set({ call: false })} />
        <CheckRow radio label="A video call" checked={draft.call} onChange={() => set({ call: true })} />
      </View>
      {draft.call ? (
        <>
          <TextBox label="Microsoft Teams link" placeholder="https://teams.microsoft.com/…" value={draft.link} onChangeText={(link) => set({ link })} maxLength={LINK_MAX} autoCapitalize="none" autoCorrect={false} />
          <CheckRow label="People wait in the Teams lobby until I let them in" checked={draft.lobby} onChange={(lobby) => set({ lobby })} />
        </>
      ) : null}
      <Pair>
        <MomentBox
          label="Answers close"
          value={draft.closes}
          min={draft.start.day}
          onChange={(closes) => {
            setOwnClose(true);
            set({ closes });
          }}
        />
        <SelectBox
          showLabel
          label="Who leads"
          value={draft.leader || LEAST}
          options={[{ key: LEAST, label: 'Whoever led least' }, ...(squad?.members.flatMap((m) => (m.id ? [{ key: m.id, label: m.name }] : [])) ?? [])]}
          onChange={(id) => set({ leader: id === LEAST ? '' : id })}
        />
      </Pair>
      <Note says="The question is pinned in the squad’s room. Anyone who can’t join can answer in writing until answers close." />
      {problem ? <Text style={ui.quiet}>{problem}</Text> : null}
    </Drawer>
  );
}

export function MoveSession({ s, session, onClose }: OneProps) {
  const [now] = useState(() => s.view.now ?? new Date());
  const [times, setTimes] = useState<SessionTimes>({ start: session.start, minutes: session.minutes, closes: session.closes });
  const [ownClose, setOwnClose] = useState(false);
  const [anyway, setAnyway] = useState(false);
  const set = (change: Partial<SessionTimes>) => {
    setAnyway(false);
    setTimes((t) => ({ ...t, ...change }));
  };
  const same = momentLabel(times.start) === momentLabel(session.start) && times.minutes === session.minutes && momentLabel(times.closes) === momentLabel(session.closes);
  const problem = timesProblem(times, now);
  const move = () =>
    s.actions
      .moveSession(session, times, anyway)
      .then(onClose)
      .catch((e: unknown) => setAnyway(isClash(e)));
  return (
    <Drawer
      visible
      title="Move this session"
      subtitle={squadOf(s.view.squads, session.squad)?.name}
      onClose={onClose}
      footer={
        <>
          <PageButton look="quiet" label="Keep the first time" onPress={onClose} />
          <PageButton label={anyway ? 'Move it anyway' : 'Move session'} disabled={same || problem !== ''} onPress={move} />
        </>
      }>
      <Text style={ui.strong}>{session.question}</Text>
      <Pair>
        <MomentBox label="Day and time" value={times.start} min={s.view.today} onChange={(start) => set({ start, ...(ownClose ? {} : { closes: closesUsually(start) }) })} />
        <Length minutes={times.minutes} onChange={(minutes) => set({ minutes })} />
      </Pair>
      <MomentBox
        label="Answers close"
        value={times.closes}
        min={times.start.day}
        onChange={(closes) => {
          setOwnClose(true);
          set({ closes });
        }}
      />
      <Note says="The squad is told the new time, and their reminders move with it." />
      {problem ? <Text style={ui.quiet}>{problem}</Text> : null}
    </Drawer>
  );
}

export function CancelSession({ s, session, onClose }: OneProps) {
  return (
    <Drawer
      visible
      title="Cancel this session"
      subtitle={squadOf(s.view.squads, session.squad)?.name}
      onClose={onClose}
      footer={
        <>
          <PageButton look="quiet" label="Keep the session" onPress={onClose} />
          <PageButton look="danger" label="Cancel session" onPress={() => s.actions.cancelSession(session).then(onClose).catch(quietly)} />
        </>
      }>
      <Text style={ui.strong}>{session.question}</Text>
      <Text style={ui.text}>{momentLabel(session.start)}</Text>
      <Note says="The squad is told at once that it won’t be held, and that nothing is expected of them for it." />
    </Drawer>
  );
}

export function CloseSession({ s, session, onClose }: OneProps) {
  const [words, setWords] = useState({ summary: '', unresolved: '', next: '' });
  const set = (change: Partial<typeof words>) => setWords((w) => ({ ...w, ...change }));
  const close = () => s.actions.closeSession(session, words).then(onClose).catch(quietly);
  return (
    <Drawer visible title="Close with a summary" subtitle={squadOf(s.view.squads, session.squad)?.name} onClose={onClose} footer={<Wide label="Close session" disabled={words.summary.trim() === ''} onPress={close} />}>
      <Text style={ui.strong}>{session.question}</Text>
      <Facts
        items={[
          ['Answered in writing', session.answered.join(', ') || 'Nobody yet'],
          ['Not yet', session.notYet.join(', ') || 'Nobody'],
        ]}
      />
      {session.call ? <Text style={ui.quiet}>Someone who hasn’t written may still have come to the call.</Text> : null}
      <TextBox label="What the squad decided" value={words.summary} onChangeText={(summary) => set({ summary })} maxLength={QUESTION_MAX} tall />
      <TextBox label="Still open (optional)" value={words.unresolved} onChangeText={(unresolved) => set({ unresolved })} maxLength={QUESTION_MAX} />
      <TextBox label="What comes next (optional)" value={words.next} onChangeText={(next) => set({ next })} maxLength={NEXT_MAX} />
      <Note says={`The summary is pinned in the squad’s room. Answers are still taken until ${momentLabel(session.closes)}. It marks nobody.`} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  half: { flex: 1, minWidth: 0 },
  ways: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.lg },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSelected },
  noteText: { ...TypeScale.bodySecondary, color: Maple.body },
});
