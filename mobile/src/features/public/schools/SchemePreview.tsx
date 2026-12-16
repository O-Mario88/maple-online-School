/**
 * The For Schools curriculum preview (Dec 2026 reference): a tab for each curriculum, its levels down
 * the side with their classes, and the chosen level's sample scheme of work: on wide screens its first
 * four topics with each topic's first objective, as the reference's table; phones list every topic.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { CARD_SHADOW } from '../palette';
import type { Scheme, SchoolsPreview } from './schools';

/** The levels column's width, the number column's and the topic column's share (the reference at 1920 wide). */
const LEVELS = 228;
const NUMBER = 72;
const TOPIC = '28%';
/** The table shows a glimpse: this many topics, one objective each. */
const TABLE_TOPICS = 4;
const NONE = '—';

const levelName = (sc: Scheme) => (sc.classes ? `${sc.level} (${sc.classes})` : sc.level);

function TrackTabs({ tracks, track, onTrack }: { tracks: readonly string[]; track: string; onTrack: (t: string) => void }) {
  return (
    <View style={s.tabs} accessibilityRole="tablist">
      {tracks.map((t) => (
        <Tap key={t} role="tab" label={t} selected={t === track} onPress={() => onTrack(t)} style={[s.tab, t === track && s.tabOn]} hoverStyle={s.tabHover}>
          <Text style={[s.tabText, t === track && s.tabTextOn]}>{t}</Text>
        </Tap>
      ))}
    </View>
  );
}

function Levels({ schemes, level, onLevel, wide }: { schemes: readonly Scheme[]; level: Scheme; onLevel: (s: Scheme) => void; wide: boolean }) {
  return (
    <View style={wide ? s.levels : s.levelsPhone}>
      {schemes.map((sc) => {
        const on = sc === level;
        return (
          <Tap key={`${sc.country}-${sc.level}`} role="tab" label={levelName(sc)} selected={on} onPress={() => onLevel(sc)} style={[wide ? s.level : s.levelPhone, on && s.levelOn]} hoverStyle={on ? undefined : s.levelHover}>
            <Icon name="book" size={IconSize.inline} color={on ? Maple.white : Maple.blueText} />
            <Text style={[s.levelText, on && s.levelTextOn]}>{levelName(sc)}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

function Objectives({ list }: { list: readonly string[] }) {
  if (list.length === 0) return <Text style={s.cell}>{NONE}</Text>;
  return (
    <View style={s.objectives}>
      {list.map((o) => (
        <Text key={o} style={s.cell}>
          {o}
        </Text>
      ))}
    </View>
  );
}

function SchemeTable({ scheme, words, wide }: { scheme: Scheme; words: SchoolsPreview; wide: boolean }) {
  return (
    <View style={s.scheme}>
      <View style={s.schemeHead}>
        <Text style={s.schemeTitle}>{`${scheme.className} – ${scheme.subject}`}</Text>
        <Text style={s.schemeSub}>{`${words.schemeLabel} · ${scheme.track}, ${scheme.country} · ${levelName(scheme)}`}</Text>
      </View>
      {wide ? (
        <View style={s.table}>
          <View style={[s.row, s.headRow]}>
            <Text style={[s.head, s.number]}>{words.number}</Text>
            <Text style={[s.head, s.topic]}>{words.topic}</Text>
            <Text style={[s.head, s.flex]}>{words.objectives}</Text>
          </View>
          {scheme.topics.slice(0, TABLE_TOPICS).map((t) => (
            <View key={t.position} style={s.row}>
              <Text style={[s.cellStrong, s.number]}>{t.position}</Text>
              <Text style={[s.cell, s.topic]} numberOfLines={1}>
                {t.title}
              </Text>
              <Text style={[s.cell, s.flex]} numberOfLines={1}>
                {t.objectives[0] ?? NONE}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={s.cards}>
          {scheme.topics.map((t) => (
            <View key={t.position} style={s.card}>
              <Text style={s.cellStrong}>{`${t.position}. ${t.title}`}</Text>
              <Objectives list={t.objectives} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function SchemePreview({ words, schemes, wide }: { words: SchoolsPreview; schemes: readonly Scheme[]; wide: boolean }) {
  const tracks = [...new Set(schemes.map((sc) => sc.track))];
  const [track, setTrack] = useState(tracks[0] ?? '');
  const ofTrack = schemes.filter((sc) => sc.track === track);
  const [picked, setPicked] = useState<Scheme | null>(null);
  const level = picked && ofTrack.includes(picked) ? picked : ofTrack[0];
  if (!level) return null;
  return (
    <View style={[s.panel, CARD_SHADOW]}>
      <View style={wide ? s.topWide : s.top}>
        <View style={s.heading}>
          <Text style={s.title} accessibilityRole="header">
            {words.title}
          </Text>
          <Text style={s.sub}>{words.sub}</Text>
        </View>
        <TrackTabs tracks={tracks} track={track} onTrack={setTrack} />
      </View>
      <View style={wide ? s.bodyWide : s.body}>
        <Levels schemes={ofTrack} level={level} onLevel={setPicked} wide={wide} />
        <SchemeTable scheme={level} words={words} wide={wide} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { flexGrow: 1, gap: Space.xs, paddingHorizontal: Space.xl, paddingTop: Space.md, paddingBottom: Space.xl, borderRadius: Radii.panel, backgroundColor: Maple.surface },
  top: { gap: Space.md },
  topWide: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Space.lg },
  heading: { flexShrink: 1, gap: Space.xxs },
  title: { ...TypeScale.displayCard, color: Maple.navy },
  sub: { ...TypeScale.bodySecondary, color: Maple.secondary },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'flex-start', padding: Space.xxs, gap: Space.xxs, borderRadius: Radii.controlLarge, backgroundColor: Maple.subtle, borderWidth: 1, borderColor: Maple.border },
  tab: { minHeight: ControlHeight.compact, justifyContent: 'center', paddingHorizontal: Space.md, borderRadius: Radii.control },
  tabOn: { backgroundColor: Maple.surface, borderWidth: 1, borderColor: Maple.border },
  tabHover: { backgroundColor: Maple.blueSoft },
  tabText: { ...TypeScale.label, color: Maple.body },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  body: { gap: Space.md },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.lg },
  levels: { width: LEVELS, gap: Space.xxs, padding: Space.xs, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border },
  levelsPhone: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  level: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: ControlHeight.standard, paddingHorizontal: Space.sm, borderRadius: Radii.control },
  levelPhone: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.standard, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  levelOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  levelHover: { backgroundColor: Maple.blueSoft },
  levelText: { ...TypeScale.label, color: Maple.navy, flexShrink: 1 },
  levelTextOn: { fontWeight: '600', color: Maple.white },
  scheme: { flex: 1, minWidth: 0, gap: Space.xs, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border },
  schemeHead: { gap: Space.xxs },
  schemeTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  schemeSub: { ...TypeScale.meta, color: Maple.secondary },
  table: { borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: ControlHeight.compact, paddingHorizontal: Space.md, borderTopWidth: 1, borderTopColor: Maple.border },
  headRow: { borderTopWidth: 0, backgroundColor: Maple.subtle },
  head: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  number: { width: NUMBER },
  topic: { width: TOPIC },
  flex: { flex: 1, minWidth: 0 },
  objectives: { gap: Space.xxs },
  cell: { ...TypeScale.bodySecondary, color: Maple.body },
  cellStrong: { ...TypeScale.bodySecondary, fontWeight: '600', color: Maple.navy },
  cards: { gap: Space.sm },
  card: { gap: Space.xxs, paddingBottom: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
});
