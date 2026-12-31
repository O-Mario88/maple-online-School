/**
 * The learners asking to join a squad (approved by Edwin, 31 December 2026): a learner asks with one press on the
 * Discover Squads tab, and the class's teacher adds them or says not now.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, PageButton, PageCard, TextBox } from '@/features/learner/activity/parts';
import { Drawer } from '@/features/teacher/marking/marking-parts';

import { type AsksToJoin, WORD_MAX } from './squad-room';
import { Count } from './squads-parts';
import type { RoomProps } from './SquadWorkspace';

const quietly = () => undefined;
const firstName = (name: string) => name.split(' ')[0];

function NotNow({ s, squad, one, onClose }: RoomProps & { readonly one: AsksToJoin; readonly onClose: () => void }) {
  const [word, setWord] = useState('');
  const name = firstName(one.name);
  const tell = () => s.actions.room.notNow(one.id, word.trim()).then(onClose).catch(quietly);
  return (
    <Drawer visible title={`Not now for ${one.name}?`} onClose={onClose}>
      <Text style={ui.text}>{`${name} is told that you cannot add them to ${squad.name} now. They can ask again from tomorrow.`}</Text>
      <TextBox label={`A word to ${name} (optional)`} placeholder="For example: finish the fractions exercise first, then ask me again." value={word} onChangeText={setWord} maxLength={WORD_MAX} tall />
      <PageButton block label={`Tell ${name}`} onPress={tell} />
      <PageButton block look="quiet" label="Cancel" onPress={onClose} />
    </Drawer>
  );
}

export function AskingToJoin(props: RoomProps) {
  const { s, room, phone } = props;
  const [refusing, setRefusing] = useState<AsksToJoin | null>(null);
  if (room.asking.length === 0) return null;
  const max = room.settings.max ?? room.members.length;
  const full = room.members.length >= max;
  return (
    <PageCard title="Asking to join" icon="people" beside={<Count n={room.asking.length} />}>
      <Text style={ui.quiet}>{`${room.members.length} of ${max} places are taken.${full ? ' Raise the maximum in Settings to add another.' : ''}`}</Text>
      {room.asking.map((one) => (
        <View key={one.id} style={[styles.one, phone && styles.stacked]}>
          <View style={[ui.row, !phone && ui.grow]}>
            <Face face={one.face} name={one.name} size={40} />
            <View style={[ui.grow, ui.stackTight]}>
              <Text style={ui.strong}>{one.name}</Text>
              <Text style={ui.quiet}>{`Asked ${one.asked}`}</Text>
            </View>
          </View>
          <View style={ui.wrap}>
            <PageButton look="quiet" label="Not now" says={`Not now for ${one.name}`} onPress={() => setRefusing(one)} />
            <PageButton label="Add to squad" says={`Add ${one.name} to the squad`} disabled={full} onPress={() => s.actions.room.letIn(one.id).catch(quietly)} />
          </View>
        </View>
      ))}
      {refusing ? <NotNow {...props} one={refusing} onClose={() => setRefusing(null)} /> : null}
    </PageCard>
  );
}

const styles = StyleSheet.create({
  one: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
});
