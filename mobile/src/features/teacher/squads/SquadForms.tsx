/**
 * Create squad and Group learners, drawn from Edwin's written specification of 24 December 2026 (it has no picture of
 * them). A squad's chat is never opened here: it stays closed until its set-up is finished.
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SearchField } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, LinkButton, PageButton, TextBox } from '@/features/learner/activity/parts';
import { CheckRow, Drawer, Facts, Part, SelectBox } from '@/features/teacher/marking/marking-parts';
import { parseDay, typedDay } from '@/lib/format/dates';

import { GROUP_METHODS, type GroupMethod, groupsProblem, moved, NAME_MAX, newSquadProblem, type NewSquad, type ProposedGroup, RULES_MAX, sizeTyped, TEXT_MAX, USUAL_SIZE } from './squad-forms';
import type { SquadsPageState } from './useSquadsPage';

const quietly = () => undefined;
const toggled = (list: readonly string[], item: string): readonly string[] => (list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
const NOBODY = 'No co-moderator';

interface FormProps {
  readonly s: SquadsPageState;
  readonly onClose: () => void;
}

function Learners({ s, chosen, max, onToggle }: { s: SquadsPageState; chosen: readonly string[]; max: number | null; onToggle: (id: string) => void }) {
  const [words, setWords] = useState('');
  const q = words.trim().toLowerCase();
  const shown = s.view.roster.learners.filter((l) => l.name.toLowerCase().includes(q));
  return (
    <Part title="Learners" note={`${chosen.length} of ${max ?? '–'} chosen. Only learners in ${s.view.className} are listed.`}>
      <SearchField label="Search learners" value={words} onChangeText={setWords} />
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.learners} nestedScrollEnabled>
        {shown.map((l) => (
          <CheckRow key={l.id} label={l.name} checked={chosen.includes(l.id)} onChange={() => onToggle(l.id)} />
        ))}
        {shown.length === 0 ? <Text style={ui.text}>No learner matches.</Text> : null}
      </ScrollView>
    </Part>
  );
}

export function CreateSquad({ s, onClose }: FormProps) {
  const { roster, squads, className, subject, today } = s.view;
  const [draft, setDraft] = useState<NewSquad>(() => ({ name: '', description: '', topic: '', outcomes: [], objective: '', max: USUAL_SIZE, learners: [], start: today, end: '', coModerator: '', rules: roster.rules, video: false, groupWork: true }));
  const [size, setSize] = useState(String(USUAL_SIZE));
  const [days, setDays] = useState({ start: typedDay(today), end: '' });
  const set = (change: Partial<NewSquad>) => setDraft((d) => ({ ...d, ...change }));
  const setDay = (key: 'start' | 'end', text: string) => {
    setDays((d) => ({ ...d, [key]: text }));
    const read = parseDay(text);
    set({ [key]: 'day' in read ? read.day : '' });
  };
  const endRead = parseDay(days.end);
  const wrongEnd = days.end.trim() !== '' && 'error' in endRead ? `End date: ${endRead.error}` : '';
  const problem = newSquadProblem(draft, squads.map((q) => q.name)) || wrongEnd;
  const topic = roster.topics.find((t) => t.name === draft.topic);
  const create = () => s.actions.create({ ...draft, name: draft.name.trim() }).then(onClose).catch(quietly);
  return (
    <Drawer
      visible
      title="Create squad"
      subtitle={`${className} · ${subject}`}
      onClose={onClose}
      footer={
        <>
          <PageButton look="quiet" label="Cancel" onPress={onClose} />
          <PageButton label="Create squad" icon="plus" disabled={problem !== ''} onPress={create} />
        </>
      }>
      <Part title="The squad">
        <TextBox label="Squad name" value={draft.name} onChangeText={(name) => set({ name })} maxLength={NAME_MAX} />
        <TextBox label="Description (optional)" value={draft.description} onChangeText={(description) => set({ description })} maxLength={TEXT_MAX} tall />
        <SelectBox showLabel label="Topic" value={draft.topic} options={roster.topics.map((t) => ({ key: t.name, label: t.name }))} onChange={(name) => set({ topic: name, outcomes: [] })} />
        {topic ? (
          <View style={ui.stackTight}>
            <Text style={ui.label}>Learning outcomes</Text>
            {topic.outcomes.map((o) => (
              <CheckRow key={o} label={o} checked={draft.outcomes.includes(o)} onChange={() => set({ outcomes: toggled(draft.outcomes, o) })} />
            ))}
          </View>
        ) : null}
        <TextBox label="Objective" placeholder="What will this squad help its learners to do?" value={draft.objective} onChangeText={(objective) => set({ objective })} maxLength={TEXT_MAX} tall />
      </Part>
      <Part title="Size and dates">
        <TextBox
          label="Maximum number of learners"
          value={size}
          keyboardType="number-pad"
          maxLength={2}
          onChangeText={(text) => {
            setSize(text);
            set({ max: sizeTyped(text) });
          }}
        />
        <View style={styles.pair}>
          <View style={styles.half}>
            <TextBox label="Start date" placeholder="DD/MM/YYYY" value={days.start} onChangeText={(t) => setDay('start', t)} />
          </View>
          <View style={styles.half}>
            <TextBox label="End date (optional)" placeholder="DD/MM/YYYY" value={days.end} onChangeText={(t) => setDay('end', t)} />
          </View>
        </View>
      </Part>
      <Learners s={s} chosen={draft.learners} max={draft.max} onToggle={(id) => set({ learners: toggled(draft.learners, id) })} />
      <Part title="Who looks after it">
        <Facts items={[['Teacher', roster.teacher]]} />
        <SelectBox showLabel label="Co-moderator" value={draft.coModerator || NOBODY} options={[NOBODY, ...roster.coModerators].map((n) => ({ key: n, label: n }))} onChange={(n) => set({ coModerator: n === NOBODY ? '' : n })} />
      </Part>
      <Part title="Discussion and group work">
        <TextBox label="Discussion rules" value={draft.rules} onChangeText={(rules) => set({ rules })} maxLength={RULES_MAX} tall />
        <CheckRow label="Allow video discussions" detail="You start each one, and it runs in Microsoft Teams." checked={draft.video} onChange={(video) => set({ video })} />
        <CheckRow label="Allow group work" detail="Each learner also hands in their own part, which is assessed apart from the group’s." checked={draft.groupWork} onChange={(groupWork) => set({ groupWork })} />
        <View style={ui.row}>
          <Icon name="lock" size={18} color={Maple.secondary} />
          <Text style={[ui.quiet, ui.grow]}>The chat stays closed until you finish its set-up.</Text>
        </View>
      </Part>
      {problem ? <Text style={ui.quiet}>{problem}</Text> : null}
    </Drawer>
  );
}

function Proposal({ s, groups, onChange }: { s: SquadsPageState; groups: readonly ProposedGroup[]; onChange: (groups: readonly ProposedGroup[]) => void }) {
  const places = groups.map((g, i) => ({ key: String(i), label: g.name || `Squad ${i + 1}` }));
  const byId = new Map(s.view.roster.learners.map((l) => [l.id, l]));
  return (
    <>
      {groups.map((g, at) => (
        <View key={at} style={styles.group}>
          <TextBox label={`Name of squad ${at + 1}`} value={g.name} maxLength={NAME_MAX} onChangeText={(name) => onChange(groups.map((x, i) => (i === at ? { ...x, name } : x)))} />
          <Text style={ui.quiet}>{[g.topic, `${g.learners.length} ${g.learners.length === 1 ? 'learner' : 'learners'}`].filter(Boolean).join(' · ')}</Text>
          {g.why ? <Text style={ui.text}>{g.why}</Text> : null}
          {g.learners.map((id) => {
            const l = byId.get(id);
            return l ? (
              <View key={id} style={[ui.row, ui.line, styles.member]}>
                <Face face={l.face} name={l.name} size={32} />
                <Text style={[ui.strong, ui.grow]}>{l.name}</Text>
                <View style={styles.place}>
                  <SelectBox label={`Squad for ${l.name}`} value={String(at)} options={places} onChange={(to) => onChange(moved(groups, id, Number(to)))} />
                </View>
              </View>
            ) : null;
          })}
        </View>
      ))}
    </>
  );
}

export function GroupLearners({ s, onClose }: FormProps) {
  const [method, setMethod] = useState<GroupMethod>('mixed');
  const [topic, setTopic] = useState('');
  const [size, setSize] = useState(String(USUAL_SIZE));
  const [groups, setGroups] = useState<readonly ProposedGroup[] | null>(null);
  const each = sizeTyped(size);
  const manual = method === 'manual';
  const suggest = () => (each === null ? undefined : s.actions.suggest(method, topic, each).then(setGroups).catch(quietly));
  const problem = groups && each !== null ? groupsProblem(groups, each, s.view.squads.map((q) => q.name)) : '';
  if (groups) {
    const make = () => s.actions.makeGroups(groups, each ?? USUAL_SIZE).then(onClose).catch(quietly);
    return (
      <Drawer
        visible
        title="Check the squads"
        subtitle={`${s.view.className} · ${s.view.subject}`}
        onClose={onClose}
        footer={
          <>
            <PageButton look="quiet" label="Back" onPress={() => setGroups(null)} />
            <PageButton label={`Create ${groups.length} squads`} disabled={problem !== ''} onPress={make} />
          </>
        }>
        <Part title="Suggested squads" note="Nothing is saved yet. Rename a squad or move a learner, then create them. Learners are never told why they were put together.">
          <Proposal s={s} groups={groups} onChange={setGroups} />
        </Part>
        {problem ? <Text style={ui.error}>{problem}</Text> : null}
      </Drawer>
    );
  }
  return (
    <Drawer
      visible
      title="Group learners"
      subtitle={`${s.view.className} · ${s.view.subject}`}
      onClose={onClose}
      footer={
        <>
          <PageButton look="quiet" label="Cancel" onPress={onClose} />
          {manual ? <PageButton forward label="Choose the members" onPress={() => s.setDrawer({ kind: 'create' })} /> : <PageButton forward label="Suggest squads" disabled={each === null || topic === ''} onPress={suggest} />}
        </>
      }>
      <Part title="How to group them">
        <View accessibilityRole="radiogroup" accessibilityLabel="How to group them">
          {GROUP_METHODS.map((m) => (
            <CheckRow key={m.key} radio label={m.label} detail={m.detail} checked={m.key === method} onChange={() => setMethod(m.key)} />
          ))}
        </View>
      </Part>
      {manual ? null : (
        <Part title="Topic and size" note={`${s.view.roster.learners.length} learners in ${s.view.className}`}>
          <SelectBox showLabel label="Topic" value={topic} options={s.view.roster.topics.map((t) => ({ key: t.name, label: t.name }))} onChange={setTopic} />
          <TextBox label="Learners in each squad, at most" value={size} onChangeText={setSize} keyboardType="number-pad" maxLength={2} />
          {each === null ? <Text style={ui.error}>Give a number from 2 to 12.</Text> : null}
        </Part>
      )}
      <LinkButton plain label="Create one squad instead" onPress={() => s.setDrawer({ kind: 'create' })} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  learners: { maxHeight: 320, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.controlLarge },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  half: { flex: 1, minWidth: 200 },
  group: { gap: Space.xs, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.controlLarge },
  member: { paddingTop: Space.xs },
  place: { width: 148 },
});
