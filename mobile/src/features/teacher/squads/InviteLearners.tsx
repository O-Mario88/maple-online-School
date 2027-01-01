/** Asking learners of the class into a squad (approved by Edwin, 30 December 2026). Nobody joins until they say yes. */
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { DayBox } from '@/features/school/kit/DayBox';
import { CheckRow, Drawer } from '@/features/teacher/marking/marking-parts';

import { addable, answerDays, type Invited, INVITE_MAX, inviteSays, latestInvitation, type SquadRoom } from './squad-room';
import type { Squad } from './squads-page';
import type { SquadsPageState } from './useSquadsPage';

const quietly = () => undefined;

export function InviteLearners({ s, squad, room, onClose }: { readonly s: SquadsPageState; readonly squad: Squad; readonly room: SquadRoom; readonly onClose: () => void }) {
  const days = answerDays(s.view.today);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [purpose, setPurpose] = useState('');
  const [instead, setInstead] = useState('');
  const [by, setBy] = useState(days.usual);
  const learners = addable(s.view.roster.learners, room.members, room.settings.max ?? room.members.length).map((l) => ({ ...l, asked: latestInvitation(room.invited, l.id) }));
  const waits = (asked?: Invited) => asked?.status === 'open';
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const ready = chosen.length > 0 && purpose.trim() !== '' && instead.trim() !== '';
  const send = () => s.actions.room.invite({ learners: chosen, purpose: purpose.trim(), instead: instead.trim(), by }).then(onClose).catch(quietly);
  const label = chosen.length === 0 ? 'Send invitations' : `Send ${chosen.length} ${chosen.length === 1 ? 'invitation' : 'invitations'}`;
  return (
    <Drawer visible title={`Invite learners to ${squad.name}`} onClose={onClose}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.list} nestedScrollEnabled>
        {learners.map((l) =>
          waits(l.asked) ? (
            <View key={l.id} style={styles.asked}>
              <Text style={ui.text}>{l.name}</Text>
              <Text style={ui.quiet}>{inviteSays(l.asked)}</Text>
            </View>
          ) : (
            <CheckRow key={l.id} label={l.name} detail={inviteSays(l.asked) || s.view.className} checked={chosen.includes(l.id)} onChange={() => toggle(l.id)} />
          ),
        )}
        {learners.length === 0 ? <Text style={ui.text}>Everyone in the class is in this squad.</Text> : null}
      </ScrollView>
      <TextBox label="What the squad is for" placeholder="For example: four weeks on percentages before the test." value={purpose} onChangeText={setPurpose} maxLength={INVITE_MAX} tall />
      <TextBox label="What they can do instead" placeholder="For example: the same practice alone, on My Plan." value={instead} onChangeText={setInstead} maxLength={INVITE_MAX} tall />
      <DayBox label="Answer by" value={by} onChange={setBy} min={s.view.today} max={days.last} />
      <View style={styles.note}>
        <Text style={ui.quiet}>Nobody joins until they say yes. Saying no costs nothing.</Text>
      </View>
      <PageButton block label={label} disabled={!ready} onPress={send} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: 220 },
  asked: { paddingVertical: Space.xs },
  note: { padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
});
