/** Who is in a squad and what each looks after, and what the squad studies from. */
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { SearchField } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, IconTap, PageButton, PageCard } from '@/features/learner/activity/parts';
import { CheckRow, SelectBox } from '@/features/teacher/marking/marking-parts';
import { typedDay } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';

import { AskingToJoin } from './AskingToJoin';
import { addable, isMuted, MUTE_DAYS, type Resource, RESOURCE_LABEL, type ResourceKind, ROLES, type RoomMember } from './squad-room';
import { SQUAD_MIN } from './squad-forms';
import { Badge, Tile, type TileTone } from './squads-parts';
import type { RoomProps } from './SquadWorkspace';

const quietly = () => undefined;
const NO_ROLE = 'No role';

function Member({ s, room, squad, m, phone }: RoomProps & { m: RoomMember }) {
  const [open, setOpen] = useState(false);
  const act = s.actions.room;
  const muted = isMuted(m, s.view.today);
  const others = s.view.squads.filter((q) => q.id !== squad.id && !q.members.some((p) => (p.id === undefined ? p.name === m.name : p.id === m.id))).map((q) => ({ key: q.id, label: q.name }));
  const least = room.members.length <= SQUAD_MIN;
  const role = <SelectBox label={`Role of ${m.name}`} value={m.role || NO_ROLE} options={[NO_ROLE, ...ROLES].map((r) => ({ key: r, label: r }))} onChange={(r) => act.setRole(m.id, r === NO_ROLE ? '' : r).catch(quietly)} />;
  return (
    <View style={[ui.line, styles.member]}>
      <View style={ui.row}>
        <Face face={m.face} name={m.name} size={40} />
        <View style={[ui.grow, ui.stackTight]}>
          <Text style={ui.strong}>{m.name}</Text>
          {muted ? <Badge label={`Can’t write until ${typedDay(m.mutedUntil)}`} /> : null}
        </View>
        {phone ? null : <View style={styles.role}>{role}</View>}
        <IconTap icon="more" label={`Manage ${m.name}`} onPress={() => setOpen(!open)} />
      </View>
      {phone ? role : null}
      {open ? (
        <View style={styles.manage}>
          <View style={ui.wrap}>
            {muted ? <PageButton look="quiet" icon="chat" label="Let them write again" onPress={() => act.mute(m.id, 0).catch(quietly)} /> : MUTE_DAYS.map((d) => <PageButton key={d} look="quiet" icon="clock" label={`Mute for ${d} ${d === 1 ? 'day' : 'days'}`} onPress={() => act.mute(m.id, d).catch(quietly)} />)}
            <PageButton look="quiet" icon="person" label="Remove from squad" disabled={least} onPress={() => act.drop(m.id).catch(quietly)} />
          </View>
          {others.length > 0 && !least ? <SelectBox showLabel label={`Move ${m.name} to`} value="" options={others} onChange={(to) => act.transfer(m.id, to).catch(quietly)} /> : null}
          <Text style={ui.quiet}>{least ? `A squad has at least ${SQUAD_MIN} learners.` : 'A learner who leaves can no longer open the squad. Their work and messages are kept.'}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function RoomMembers(props: RoomProps) {
  const { s, room } = props;
  const [adding, setAdding] = useState(false);
  const [words, setWords] = useState('');
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const max = room.settings.max ?? room.members.length;
  const spare = max - room.members.length;
  const found = addable(s.view.roster.learners, room.members, max).filter((l) => l.name.toLowerCase().includes(words.trim().toLowerCase()));
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < spare ? [...c, id] : c));
  const add = () =>
    s.actions.room
      .add(chosen)
      .then(() => {
        setChosen([]);
        setAdding(false);
      })
      .catch(quietly);
  return (
    <>
      <AskingToJoin {...props} />
      <PageCard title="Members" icon="people" aside={spare > 0 ? <View style={ui.wrap}><PageButton look="quiet" icon="mail" label="Invite learners" onPress={() => s.setDrawer({ kind: 'invite' })} /><PageButton look="quiet" icon="userPlus" label="Add learners" onPress={() => setAdding(!adding)} /></View> : undefined}>
        <Text style={ui.quiet}>{`${room.members.length} of ${max} learners.${spare > 0 ? '' : ' The squad is full: raise the maximum in Settings to add another.'}`}</Text>
        {adding && spare > 0 ? (
          <View style={ui.stack}>
            <SearchField label="Search the class" value={words} onChangeText={setWords} />
            <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.list} nestedScrollEnabled>
              {found.map((l) => (
                <CheckRow key={l.id} label={l.name} checked={chosen.includes(l.id)} onChange={() => toggle(l.id)} />
              ))}
              {found.length === 0 ? <Text style={ui.text}>No learner matches.</Text> : null}
            </ScrollView>
            <View style={ui.between}>
              <Text style={ui.quiet}>{`${chosen.length} chosen. There is room for ${spare}.`}</Text>
              <PageButton label="Add to squad" disabled={chosen.length === 0} onPress={add} />
            </View>
          </View>
        ) : null}
        <View>
          {room.members.map((m) => (
            <Member key={m.id} {...props} m={m} />
          ))}
        </View>
      </PageCard>
    </>
  );
}

const KIND: Readonly<Record<ResourceKind, readonly [TileTone, IconName]>> = { book: ['blue', 'book'], video: ['purple', 'video'], lesson: ['green', 'playLine'], paper: ['peach', 'doc'] };

function ResourceRow({ r, action }: { r: Resource; action: { readonly label: string; readonly onPress: () => void } }) {
  const [tone, icon] = KIND[r.kind];
  return (
    <View style={[ui.line, ui.row, styles.member]}>
      <Tile tone={tone} icon={icon} />
      <View style={[ui.grow, ui.stackTight]}>
        <Text style={ui.strong}>{r.title}</Text>
        <Text style={ui.quiet}>{`${RESOURCE_LABEL[r.kind]} · ${r.detail}`}</Text>
      </View>
      <PageButton look="quiet" label={action.label} says={`${action.label} ${r.title}`} onPress={action.onPress} />
    </View>
  );
}

export function RoomResources({ s, room }: RoomProps) {
  const [adding, setAdding] = useState(false);
  const act = s.actions.room;
  const rest = room.library.filter((x) => !room.resources.some((r) => r.id === x.id));
  return (
    <>
      <PageCard title="What the squad studies from" icon="book" aside={<PageButton look="quiet" icon="plus" label="Add a resource" onPress={() => setAdding(!adding)} />}>
        <View>
          {room.resources.map((r) => (
            <ResourceRow key={r.id} r={r} action={{ label: 'Remove', onPress: () => void act.takeResource(r.id).catch(quietly) }} />
          ))}
          {room.resources.length === 0 ? <Text style={ui.text}>Nothing is assigned yet.</Text> : null}
        </View>
        <Text style={ui.quiet}>Opening a resource is never counted as learning. Links and files learners share wait in Moderation until you allow them.</Text>
      </PageCard>
      {adding ? (
        <PageCard title="Add from your class’s library" icon="plus">
          <View>
            {rest.map((r) => (
              <ResourceRow key={r.id} r={r} action={{ label: 'Assign', onPress: () => void act.giveResource(r.id).catch(quietly) }} />
            ))}
            {rest.length === 0 ? <Text style={ui.text}>The squad has everything in the library.</Text> : null}
          </View>
        </PageCard>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  member: { gap: Space.sm, paddingVertical: Space.sm },
  role: { width: 200 },
  manage: { gap: Space.sm, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  list: { maxHeight: 280, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.controlLarge },
});
