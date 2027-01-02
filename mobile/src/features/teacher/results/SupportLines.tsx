/**
 * What a teacher set for their learners, one line for each, with the stage it has reached: under a piece of work's results
 * and on Students' Interventions. What needs the teacher comes first, and a line opens who is in it.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Tap, useShell } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { viewedProgressHref } from '@/features/learner/progress/ViewedProgressScreen';
import { Drawer } from '@/features/teacher/marking/marking-parts';

import { BandPill, Head, TABLE_ROW } from './parts';
import { datesLine, familyWords, learnerWords, nextWords, soFarWords, STAGE, type Support, type SupportLearner, whoWords } from './support-data';

const StagePill = ({ stage }: { stage: Support['stage'] | SupportLearner['stage'] }) => (
  <View>
    <BandPill band={STAGE[stage].band} says={STAGE[stage].says} />
  </View>
);

function SupportRow({ s, wide, first, onOpen }: { s: Support; wide: boolean; first: boolean; onOpen: () => void }) {
  const label = `${s.topic}, ${whoWords(s)}, ${STAGE[s.stage].says}, ${soFarWords(s)}, ${nextWords(s)}. See the learners`;
  const what = (
    <>
      <Text style={st.title}>{s.topic}</Text>
      {s.outcome ? <Text style={st.under}>{s.outcome}</Text> : null}
    </>
  );
  if (!wide) {
    return (
      <Tap label={label} onPress={onOpen} style={[st.block, !first && st.ruled]} hoverStyle={st.hover}>
        <View>{what}</View>
        <Text style={st.cell}>{whoWords(s)}</Text>
        <StagePill stage={s.stage} />
        <Text style={st.under}>{`${soFarWords(s)} · ${nextWords(s)}`}</Text>
      </Tap>
    );
  }
  return (
    <Tap label={label} onPress={onOpen} style={[TABLE_ROW, !first && st.ruled]} hoverStyle={st.hover}>
      <View style={st.wWhat}>{what}</View>
      <Text style={[st.cell, st.wWho]}>{whoWords(s)}</Text>
      <View style={st.wStage}>
        <StagePill stage={s.stage} />
      </View>
      <Text style={[st.cell, st.wSoFar]}>{soFarWords(s)}</Text>
      <Text style={[st.cell, st.wNext]}>{nextWords(s)}</Text>
    </Tap>
  );
}

const HEAD = [
  { words: 'For what', style: { flex: 3, minWidth: 0 } },
  { words: 'Who', style: { flex: 2, minWidth: 0 } },
  { words: 'Stage', style: { width: 190 } },
  { words: 'So far', style: { flex: 2, minWidth: 0 } },
  { words: 'Next', style: { flex: 2, minWidth: 0 } },
];

function SupportBox({ s, onClose }: { s: Support; onClose: () => void }) {
  return (
    <Drawer visible title={s.topic} subtitle={s.outcome || undefined} onClose={onClose}>
      <View style={st.part}>
        <Text style={st.title}>What was set</Text>
        {s.studies.map((x) => (
          <Text key={x.id} style={st.cell}>
            {x.title}
          </Text>
        ))}
        <Text style={st.under}>{datesLine(s)}</Text>
      </View>
      <View>
        {s.learners.map((l, i) => (
          <Tap
            key={l.id}
            label={`${[l.name, STAGE[l.stage].says, learnerWords(l), familyWords(l)].filter(Boolean).join(', ')}. Opens their progress`}
            onPress={() => {
              onClose();
              router.push(viewedProgressHref(l.id, l.name));
            }}
            style={[st.person, i > 0 && st.ruled]}
            hoverStyle={st.hover}>
            <View style={st.grow}>
              <Text style={st.title}>{l.name}</Text>
              {learnerWords(l) ? <Text style={st.under}>{learnerWords(l)}</Text> : null}
              {familyWords(l) ? <Text style={st.under}>{familyWords(l)}</Text> : null}
            </View>
            <StagePill stage={l.stage} />
          </Tap>
        ))}
      </View>
    </Drawer>
  );
}

/** The lines it begins with: those that need the teacher come first. */
const LINES = 6;

export function SupportLines({ lines }: { lines: readonly Support[] }) {
  const { wide } = useShell();
  const [box, setBox] = useState('');
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, LINES);
  const open = lines.find((s) => s.key === box);
  return (
    <>
      <View>
        {wide ? <Head cells={HEAD} /> : null}
        {shown.map((s, i) => (
          <SupportRow key={s.key} s={s} wide={wide} first={i === 0} onOpen={() => setBox(s.key)} />
        ))}
      </View>
      {shown.length < lines.length ? <Button label={`Show all ${lines.length}`} variant="secondary" block onPress={() => setAll(true)} /> : null}
      <Text style={st.under}>Finishing the study doesn’t close it. Marked work afterwards does.</Text>
      {open ? <SupportBox s={open} onClose={() => setBox('')} /> : null}
    </>
  );
}

const st = StyleSheet.create({
  block: { gap: Space.xs, paddingVertical: Space.sm },
  ruled: { borderTopWidth: 1, borderTopColor: Maple.border },
  hover: { backgroundColor: Maple.blueSoft },
  grow: { flex: 1, minWidth: 0 },
  wWhat: { flex: 3, minWidth: 0 },
  wWho: { flex: 2, minWidth: 0 },
  wStage: { width: 190 },
  wSoFar: { flex: 2, minWidth: 0 },
  wNext: { flex: 2, minWidth: 0 },
  title: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  under: { ...TypeScale.meta, color: Maple.secondary },
  cell: { ...TypeScale.bodySecondary, color: Maple.body },
  part: { gap: Space.xxs },
  person: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 52, paddingVertical: Space.xs, paddingHorizontal: Space.xxs },
});
