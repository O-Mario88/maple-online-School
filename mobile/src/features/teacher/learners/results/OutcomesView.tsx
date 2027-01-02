/**
 * The Outcomes tab on Students, as Edwin approved it on 2 January 2027: from the class to the topic to the outcome to
 * the learner. Each topic stands by the learners' marked work, and each outcome by the newest marked work that names it.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, EmptyState, Tap, useShell } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { viewedProgressHref } from '@/features/learner/progress/ViewedProgressScreen';
import { Drawer } from '@/features/teacher/marking/marking-parts';
import { BAND_LOOK } from '@/lib/bands';
import { HIDDEN } from '@/lib/hidden';
import { countOf } from '@/lib/plural';

import { FilterRow } from './FilterRow';
import { assessedWords, countWords, LEVEL, type Outcome, placeWords, type Topic, type TopicDetail, topicsShown, workDay, workWords } from './outcomes-data';
import { BandPill, Head, type Reading, ScoreBar, TABLE_ROW, Waiting } from './parts';
import { bandChoices, type Filters, NO_FILTERS, type Results, termChoices } from './results-data';

interface ViewProps {
  readonly classes: Results['classes'];
  readonly terms: Results['terms'];
  readonly list: Reading<readonly Topic[]>;
  readonly filters: Filters;
  readonly onFilters: (f: Filters) => void;
  /** The topic that is open, 0 for none: on a laptop the first to look at is open already. */
  readonly open: number;
  readonly onOpen: (topic: number) => void;
  readonly onBack: () => void;
  readonly topic: Reading<TopicDetail>;
  readonly onSupport: () => void;
  readonly onRevision: () => void;
}

function TopicRow({ t, wide, first, on, onOpen }: { t: Topic; wide: boolean; first: boolean; on: boolean; onOpen: () => void }) {
  const figure = t.average === null ? <Text style={st.under}>{t.tried === 0 ? 'Not assessed yet' : 'Too few to say'}</Text> : <ScoreBar percent={t.average} />;
  const pill = <BandPill band={t.band} says={t.band === 'unknown' ? 'Assess it first' : undefined} />;
  return (
    <Tap label={`${t.name}, ${t.average === null ? assessedWords(t) : `${t.average}%`}`} onPress={onOpen} selected={on} style={[wide ? TABLE_ROW : st.block, !first && st.ruled, on && st.on]} hoverStyle={st.hover}>
      <View style={wide ? st.grow : undefined}>
        <Text style={st.title}>{t.name}</Text>
        <Text style={st.under}>{assessedWords(t)}</Text>
      </View>
      <View style={wide ? st.wScore : undefined}>{figure}</View>
      <View style={wide ? st.wBand : undefined}>{pill}</View>
    </Tap>
  );
}

function TopicList({ topics, term, band, open, onOpen, onFilters }: { topics: readonly Topic[]; term: boolean; band: string; open: number; onOpen: (id: number) => void; onFilters: (f: Filters) => void }) {
  const { wide } = useShell();
  const [all, setAll] = useState(false);
  const { marked, waiting } = topicsShown(topics, band);
  const shown = all ? [...marked, ...waiting] : marked;
  if (marked.length + waiting.length === 0) {
    return (
      <Card>
        <EmptyState
          icon="clipboard"
          title="Nothing matches these filters"
          body="Choose another class, subject or term."
          action={<Button label="Clear the filters" variant="secondary" onPress={() => onFilters(NO_FILTERS)} />}
        />
      </Card>
    );
  }
  return (
    <Card title={term ? 'Topics this term' : 'Topics'} subtitle="By all the marked work on each topic. Work not done yet is never counted as zero.">
      {shown.length > 0 ? (
        <View>
          {wide ? <Head cells={[{ words: 'Topic', style: st.grow }, { words: 'Class average', style: st.wScore }, { words: 'Maple suggests', style: st.wBand }]} /> : null}
          {shown.map((t, i) => (
            <TopicRow key={t.id} t={t} wide={wide} first={i === 0} on={wide && t.id === open} onOpen={() => onOpen(t.id)} />
          ))}
        </View>
      ) : (
        <Text style={st.note}>Nobody is assessed on any of these topics yet. That is not a low result: no marked work is on them.</Text>
      )}
      {waiting.length > 0 && !all ? <Button label={`Show ${countOf(waiting.length, 'topic')} not assessed yet`} variant="secondary" block onPress={() => setAll(true)} /> : null}
    </Card>
  );
}

/** One outcome's learners as a bar: shown, nearly there, needs practice, and the rest not assessed. */
function OutcomeBar({ o, learners }: { o: Outcome; learners: number }) {
  const rest = Math.max(0, learners - o.shown - o.nearly - o.practice);
  const bits = [
    { key: 'shown', n: o.shown, color: BAND_LOOK.ready.bar },
    { key: 'nearly', n: o.nearly, color: BAND_LOOK.practice.bar },
    { key: 'practice', n: o.practice, color: BAND_LOOK.reteach.bar },
    { key: 'rest', n: rest, color: Maple.borderStrong },
  ];
  return (
    <View style={st.bar} {...HIDDEN}>
      {bits.map((b) => (b.n > 0 ? <View key={b.key} style={{ flex: b.n, backgroundColor: b.color }} /> : null))}
    </View>
  );
}

const KEY = [
  { says: 'Shown', color: BAND_LOOK.ready.bar },
  { says: 'Nearly there', color: BAND_LOOK.practice.bar },
  { says: 'Needs practice', color: BAND_LOOK.reteach.bar },
  { says: 'Not assessed', color: Maple.borderStrong },
] as const;

function OutcomeRow({ o, learners, wide, onOpen }: { o: Outcome; learners: number; wide: boolean; onOpen: () => void }) {
  const known = o.learners.length > 0;
  const words = (
    <View style={wide ? st.grow : undefined}>
      <Text style={st.title}>{o.name}</Text>
      <Text style={st.under}>{countWords(o)}</Text>
    </View>
  );
  if (!known) {
    return (
      <View style={[wide ? st.outcome : st.block, st.ruled]}>
        {words}
        <View>
          <BandPill band="unknown" says="Not assessed yet" />
        </View>
      </View>
    );
  }
  return (
    <Tap label={`${o.name}. ${countWords(o)}. See the learners`} onPress={onOpen} style={[wide ? st.outcome : st.block, st.ruled]} hoverStyle={st.hover}>
      {words}
      <View style={wide ? st.wBar : undefined}>
        <OutcomeBar o={o} learners={learners} />
      </View>
    </Tap>
  );
}

function OutcomeBox({ o, onClose }: { o: Outcome; onClose: () => void }) {
  return (
    <Drawer visible title="Who shows it" subtitle={o.name} onClose={onClose}>
      <View>
        {o.learners.map((l, i) => (
          <Tap
            key={l.id}
            label={`${l.name}, ${LEVEL[l.level].says}, from ${workWords(l)}, ${workDay(l)}. Opens their progress`}
            onPress={() => {
              onClose();
              router.push(viewedProgressHref(l.id, l.name));
            }}
            style={[st.person, i > 0 && st.ruled]}
            hoverStyle={st.hover}>
            <View style={st.grow}>
              <Text style={st.title}>{l.name}</Text>
              <Text style={st.under}>{workWords(l)}</Text>
              <Text style={st.under}>{workDay(l)}</Text>
            </View>
            <View>
              <BandPill band={LEVEL[l.level].band} says={LEVEL[l.level].says} />
            </View>
          </Tap>
        ))}
      </View>
    </Drawer>
  );
}

function OneTopic({ d, onBack, onSupport, onRevision }: { d: TopicDetail; onBack?: () => void; onSupport: () => void; onRevision: () => void }) {
  const { wide } = useShell();
  const [box, setBox] = useState(0);
  const inBox = d.outcomes.find((o) => o.id === box);
  return (
    <Card>
      <View style={st.heading}>
        {onBack ? (
          <Tap label="All topics" onPress={onBack} style={st.back} hoverStyle={st.hover}>
            <Text style={st.linkText}>All topics</Text>
          </Tap>
        ) : null}
        <Text style={st.under}>{placeWords(d)}</Text>
        <Text style={st.topicTitle} accessibilityRole="header" aria-level={2}>
          {d.name}
        </Text>
      </View>
      {d.outcomes.length === 0 ? (
        <Text style={st.note}>The curriculum names no outcomes for this topic in Maple yet.</Text>
      ) : (
        <View>
          <View style={st.keys}>
            {KEY.map((k) => (
              <View key={k.says} style={st.key}>
                <View style={[st.dot, { backgroundColor: k.color }]} {...HIDDEN} />
                <Text style={st.under}>{k.says}</Text>
              </View>
            ))}
          </View>
          {d.outcomes.map((o) => (
            <OutcomeRow key={o.id} o={o} learners={d.learners} wide={wide} onOpen={() => setBox(o.id)} />
          ))}
        </View>
      )}
      <View style={st.buttons}>
        <View style={st.button}>
          <Button label="Set support" block onPress={onSupport} />
        </View>
        <View style={st.button}>
          <Button label="Plan a revision lesson" variant="secondary" block onPress={onRevision} />
        </View>
      </View>
      {inBox ? <OutcomeBox o={inBox} onClose={() => setBox(0)} /> : null}
    </Card>
  );
}

export function OutcomesView({ classes, terms, list, filters, onFilters, open, onOpen, onBack, topic, onSupport, onRevision }: ViewProps) {
  const { wide } = useShell();
  if (!list.data) return <Waiting reading={list} label="Loading your classes’ topics" />;
  const one = topic.data ? <OneTopic key={topic.data.id} d={topic.data} onBack={wide ? undefined : onBack} onSupport={onSupport} onRevision={onRevision} /> : <Waiting reading={topic} label="Loading the topic" onBack={wide ? undefined : onBack} backWords="All topics" />;
  const topics = <TopicList topics={list.data} term={filters.term !== ''} band={filters.band} open={open} onOpen={onOpen} onFilters={onFilters} />;
  return (
    <>
      <FilterRow classes={classes} third={{ key: 'term', label: 'Term', choices: termChoices(terms) }} filters={filters} onFilters={onFilters} more={[{ key: 'band', label: 'What Maple suggests', choices: bandChoices }]} />
      {wide ? (
        <View style={st.columns}>
          <View style={st.left}>{topics}</View>
          {open > 0 ? <View style={st.right}>{one}</View> : null}
        </View>
      ) : (
        <View>{open > 0 ? one : topics}</View>
      )}
    </>
  );
}

const st = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.lg },
  left: { flex: 46, minWidth: 0 },
  right: { flex: 54, minWidth: 0 },
  block: { gap: Space.xs, paddingVertical: Space.sm },
  ruled: { borderTopWidth: 1, borderTopColor: Maple.border },
  on: { backgroundColor: Maple.blueSoft },
  hover: { backgroundColor: Maple.blueSoft },
  grow: { flex: 1, minWidth: 0 },
  wScore: { width: 168 },
  wBand: { width: 172 },
  wBar: { width: 200 },
  title: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  under: { ...TypeScale.meta, color: Maple.secondary },
  note: { ...TypeScale.bodySecondary, padding: Space.sm, borderRadius: Radii.control, color: Maple.body, backgroundColor: Maple.canvas },
  heading: { gap: Space.xxs },
  back: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center', borderRadius: Radii.control },
  linkText: { ...TypeScale.label, fontWeight: '600', color: Maple.blue },
  topicTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  keys: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.md, rowGap: Space.xxs, paddingBottom: Space.sm },
  key: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  dot: { width: 9, height: 9, borderRadius: 5 },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 64, paddingVertical: Space.xs },
  bar: { flexDirection: 'row', height: 9, borderRadius: 5, overflow: 'hidden' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  button: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 200 },
  person: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 52, paddingVertical: Space.xs, paddingHorizontal: Space.xxs },
});
