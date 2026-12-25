/** A squad's settings: what it is, who looks after it, what its members may do, and how it ends. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, PageCard, TextBox } from '@/features/learner/activity/parts';
import { CheckRow, SelectBox } from '@/features/teacher/marking/marking-parts';
import { parseDay, typedDay } from '@/lib/format/dates';

import { NOTE_MAX } from './ModerationTab';
import { NAME_MAX, RULES_MAX, sizeTyped, TEXT_MAX } from './squad-forms';
import { type RoomSettings, settingsProblem } from './squad-room';
import type { RoomProps } from './SquadWorkspace';

const quietly = () => undefined;
const NOBODY = 'No co-moderator';

function EndSquad({ s, squad }: RoomProps) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <PageCard title="End this squad" icon="lock">
      <Text style={ui.text}>The chat closes and learners no longer see the squad. Its messages, group work and activity log are kept for the school.</Text>
      {asking ? (
        <>
          <TextBox label="Reason" placeholder="Why is the squad ending?" value={reason} onChangeText={setReason} maxLength={NOTE_MAX} tall />
          <View style={ui.wrap}>
            <PageButton label={`End ${squad.name}`} disabled={reason.trim() === ''} onPress={() => s.actions.room.end(reason.trim()).catch(quietly)} />
            <PageButton look="quiet" label="Keep the squad" onPress={() => setAsking(false)} />
          </View>
        </>
      ) : (
        <View style={ui.row}>
          <PageButton look="quiet" label="End squad" onPress={() => setAsking(true)} />
        </View>
      )}
    </PageCard>
  );
}

export function RoomSettingsForm(props: RoomProps) {
  const { s, squad, room } = props;
  const kept = room.settings;
  const [draft, setDraft] = useState<RoomSettings>(kept);
  const [size, setSize] = useState(String(kept.max ?? ''));
  const [days, setDays] = useState({ start: typedDay(kept.start), end: kept.end ? typedDay(kept.end) : '' });
  const [saved, setSaved] = useState(false);
  const set = (change: Partial<RoomSettings>) => {
    setSaved(false);
    setDraft((d) => ({ ...d, ...change }));
  };
  const setDay = (key: 'start' | 'end', text: string) => {
    setDays((d) => ({ ...d, [key]: text }));
    const read = parseDay(text);
    set({ [key]: 'day' in read ? read.day : '' });
  };
  const endRead = parseDay(days.end);
  const wrongEnd = days.end.trim() !== '' && 'error' in endRead ? `End date: ${endRead.error}` : '';
  const problem = settingsProblem(draft, room.members.length, s.view.squads.filter((q) => q.id !== squad.id).map((q) => q.name)) || wrongEnd;
  const save = () =>
    s.actions.room
      .save(draft)
      .then(() => setSaved(true))
      .catch(quietly);
  return (
    <>
      <PageCard title="Settings" icon="settings">
        <TextBox label="Squad name" value={draft.name} onChangeText={(name) => set({ name })} maxLength={NAME_MAX} />
        <TextBox label="Description (optional)" value={draft.description} onChangeText={(description) => set({ description })} maxLength={TEXT_MAX} tall />
        <TextBox label="Objective" value={draft.objective} onChangeText={(objective) => set({ objective })} maxLength={TEXT_MAX} tall />
        <View style={styles.fields}>
          <View style={styles.field}>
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
          </View>
          <View style={styles.field}>
            <TextBox label="Start date" placeholder="DD/MM/YYYY" value={days.start} onChangeText={(t) => setDay('start', t)} />
          </View>
          <View style={styles.field}>
            <TextBox label="End date (optional)" placeholder="DD/MM/YYYY" value={days.end} onChangeText={(t) => setDay('end', t)} />
          </View>
          <View style={styles.field}>
            <SelectBox showLabel label="Co-moderator" value={draft.coModerator || NOBODY} options={[NOBODY, ...s.view.roster.coModerators].map((n) => ({ key: n, label: n }))} onChange={(n) => set({ coModerator: n === NOBODY ? '' : n })} />
          </View>
        </View>
        <TextBox label="Discussion rules" value={draft.rules} onChangeText={(rules) => set({ rules })} maxLength={RULES_MAX} tall />
        <View>
          <CheckRow label="Learners may attach files" detail="Each file waits for you before the squad can open it." checked={draft.attachments} onChange={(attachments) => set({ attachments })} />
          <CheckRow label="Allow video discussions" detail="You start each one, and it runs in Microsoft Teams." checked={draft.video} onChange={(video) => set({ video })} />
          <CheckRow label="Allow group work" detail="Each learner also hands in their own part, which is assessed apart from the group’s." checked={draft.groupWork} onChange={(groupWork) => set({ groupWork })} />
        </View>
        <View style={ui.wrap}>
          <PageButton label="Save settings" disabled={problem !== ''} onPress={save} />
          <Text style={problem ? ui.error : ui.quiet}>{problem || (saved ? 'Saved.' : '')}</Text>
        </View>
      </PageCard>
      <EndSquad {...props} />
    </>
  );
}

const styles = StyleSheet.create({
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  field: { flexGrow: 1, flexBasis: 220, minWidth: 0 },
});
