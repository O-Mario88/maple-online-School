/**
 * "From your live class": a class that has just ended offers its learners in squads, with the lesson as their main
 * discussion. The teacher looks at them, moves anyone, and opens them; until then nothing is made and no learner is told.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { LinkButton, PageButton, PageCard } from '@/features/learner/activity/parts';
import { Drawer, SelectBox } from '@/features/teacher/marking/marking-parts';
import { countOf } from '@/lib/plural';

import { type CameToClass, type ClassOffer, moderates, named, offerLine, OUT, placed, type Sharing, sharingProblem, toOpen } from './from-class';
import type { SquadsPageState } from './useSquadsPage';

const quietly = () => undefined;

export function FromClassCard({ s }: { s: SquadsPageState }) {
  const { offers } = s.view;
  if (offers.length === 0) return null;
  return (
    <PageCard title={offers.length === 1 ? 'From your live class' : 'From your live classes'}>
      <View>
        {offers.map((o, i) => (
          <View key={o.session} style={[ui.between, styles.offer, i > 0 && ui.line]}>
            <View style={[ui.grow, ui.stackTight, styles.words]}>
              <Text style={ui.strong}>{o.title}</Text>
              <Text style={ui.quiet}>{offerLine(o)}</Text>
            </View>
            <PageButton label="Review and open" says={`Review and open the squads of ${o.title}`} onPress={() => s.setDrawer({ kind: 'fromClass', session: o.session })} />
          </View>
        ))}
      </View>
    </PageCard>
  );
}

interface SquadBoxProps {
  readonly title: string;
  readonly people: readonly CameToClass[];
  /** Where a learner of this box may go; the box's own place among them. */
  readonly at: string;
  readonly places: readonly { readonly key: string; readonly label: string }[];
  readonly onPlace: (learner: CameToClass, to: string) => void;
}

/** One squad: its first names, or everybody with the squad each is in while the teacher changes it. */
function SquadBox({ title, people, at, places, onPlace }: SquadBoxProps) {
  const [changing, setChanging] = useState(false);
  return (
    <View style={styles.squad}>
      <View style={ui.between}>
        <Text style={[ui.strong, ui.grow]}>{at === OUT ? `${title} · ${people.length}` : `${title} · ${countOf(people.length, 'learner')}`}</Text>
        {people.length > 0 ? <LinkButton plain label={changing ? 'Done' : 'Change'} says={`${changing ? 'Done changing' : 'Change'} ${title}`} expanded={changing} onPress={() => setChanging((c) => !c)} /> : null}
      </View>
      {changing ? (
        people.map((l) => (
          <View key={l.id} style={[ui.row, ui.line, styles.member]}>
            <Text style={[ui.text, ui.grow]}>{l.name}</Text>
            <View style={styles.place}>
              <SelectBox label={`Squad for ${l.name}`} value={at} options={places} onChange={(to) => onPlace(l, to)} />
            </View>
          </View>
        ))
      ) : (
        <View style={styles.names}>
          {named(people).map((name, i) => (
            <View key={people[i]?.id ?? name} style={styles.name}>
              <Text style={styles.nameText}>{name}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function OpenFromClass({ s, offer, onClose }: { s: SquadsPageState; offer: ClassOffer; onClose: () => void }) {
  const [now, setNow] = useState<Sharing>({ squads: offer.groups, out: [] });
  const [topic, setTopic] = useState('');
  const squads = toOpen(now);
  const problem = sharingProblem(now);
  const places = [...now.squads.map((_, i) => ({ key: String(i), label: `Squad ${i + 1}` })), { key: OUT, label: 'In no squad' }];
  const place = (learner: CameToClass, to: string) => setNow((n) => placed(n, learner, to));
  const open = () =>
    s.actions
      .openFromClass(
        offer.session,
        topic,
        squads.map((g) => g.map((l) => l.id)),
      )
      .then(onClose)
      .catch(quietly);
  return (
    <Drawer
      visible
      title="Open squads from this class"
      subtitle={`${offer.title} · ${offer.when}`}
      onClose={onClose}
      footer={
        <>
          <PageButton look="quiet" label="Not now" onPress={onClose} />
          <PageButton label={squads.length === 1 ? 'Open the squad' : `Open ${squads.length} squads`} disabled={problem !== '' || (!offer.hasTopic && topic === '')} onPress={open} />
        </>
      }>
      <View style={ui.stackTight}>
        <Text style={styles.label}>Main discussion</Text>
        <Text style={ui.strong}>{offer.title}</Text>
      </View>
      {offer.questions.length > 0 ? (
        <View style={[ui.stackTight, ui.line, styles.part]}>
          <Text style={styles.label}>The chat starts with</Text>
          {offer.questions.map((q, i) => (
            <Text key={i} style={ui.strong}>{`“${q}”`}</Text>
          ))}
        </View>
      ) : null}
      {offer.hasTopic ? null : <SelectBox showLabel label="Topic the squads work on" value={topic} options={s.view.roster.topics.map((t) => ({ key: t.name, label: t.name }))} onChange={setTopic} />}
      {now.squads.map((g, i) => (
        <SquadBox key={i} title={`Squad ${i + 1}`} people={g} at={String(i)} places={places} onPlace={place} />
      ))}
      {now.out.length > 0 ? <SquadBox title="In no squad" people={now.out} at={OUT} places={places} onPlace={place} /> : null}
      {problem ? <Text style={ui.error}>{problem}</Text> : <Text style={ui.text}>{moderates(squads.length)}</Text>}
    </Drawer>
  );
}

const styles = StyleSheet.create({
  offer: { paddingVertical: Space.xs },
  words: { minWidth: 200 },
  part: { paddingTop: Space.sm },
  label: { ...TypeScale.label, fontWeight: '600', color: Maple.secondary },
  squad: { gap: Space.xs, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.controlLarge },
  names: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  name: { paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.pill, backgroundColor: Maple.blueSoft },
  nameText: { ...TypeScale.bodySecondary, color: Maple.body },
  member: { paddingTop: Space.xs },
  place: { width: 148 },
});
