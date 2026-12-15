/**
 * The learner home's main column: the greeting, the four numbers, the work, the next live class,
 * the subjects, the book being read and (on phones) the recorded lessons not yet watched.
 */
import { LinearGradient } from 'expo-linear-gradient';
import type { Href } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { subjectHrefFor } from '@/features/learner/subjects/subject-nav';
import type { IconName } from '@/lib/icons';

import type { DashboardLive, LearnerDashboard } from './dashboard';
import { Bar, go, IconDisc, Panel, PanelHead, subjectLook, Tinted, WorkChip } from './DashboardKit';

type D = LearnerDashboard;

const HERO_FADE = [Maple.navyDeep, Overlay.tint0B1A3FA75, Overlay.tint0B1A3FA0] as const;

export function Hero({ d, wide }: { d: D; wide: boolean }) {
  return (
    <View style={[s.hero, wide && s.heroWide]}>
      {d.hero ? <Image source={d.hero} decorative style={[s.heroPhoto, wide && s.heroPhotoWide]} contentFit="cover" /> : null}
      <LinearGradient colors={HERO_FADE} locations={[0.3, 0.55, 0.85]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      <View style={[s.heroText, wide && s.heroTextWide]}>
        <Type role="eyebrow" tone="onDark">
          {d.classLabel ? `${d.date} · ${d.classLabel}` : d.date}
        </Type>
        <Type role={wide ? 'displayTitle' : 'displayTitlePhone'} tone="onDark" pageTitle>
          {`${d.greeting} 👋`}
        </Type>
        <Type role={wide ? 'lead' : 'bodySecondary'} tone="onDark">
          {d.coverageSummary ?? (d.progress === null ? 'Keep learning, keep growing.' : 'Keep learning, keep growing. You’re making great progress!')}
        </Type>
        <View style={s.heroButtons}>
          <Button label="Continue Learning" variant="secondary" onPress={() => go('/learn/subjects')} />
          {wide ? <Button label="Join a Live Class" variant="inverse" icon="play" onPress={() => go('/learn/live')} /> : null}
        </View>
      </View>
    </View>
  );
}

interface StatTile {
  key: string;
  icon: IconName;
  label: string;
  value: string;
  sub: string;
  color: string;
  soft: string;
  /** The phone tile's pale background and the pill behind its last line (Edwin's tile design, 15 Dec 2026). */
  tile: string;
  pill: string;
  href: Href;
}

function statTiles(d: D, wide: boolean): StatTile[] {
  return [
    {
      key: 'progress',
      icon: 'chart',
      label: wide ? 'Overall Progress' : 'Progress',
      value: d.progress === null ? '–' : `${d.progress}%`,
      sub: d.progressDelta ?? (wide ? 'Term average' : 'Average'),
      color: Maple.blue,
      soft: Maple.blueSoft,
      tile: Maple.blueSoft,
      pill: Maple.blueSelected,
      href: '/learn/progress',
    },
    { key: 'todo', icon: 'clipboard', label: wide ? 'Assignments' : 'Work', value: String(d.toDo), sub: 'To do', color: Palette.orange700, soft: Palette.orange100, tile: Palette.orange50, pill: Palette.orange100, href: '/learn/assignments' },
    { key: 'marked', icon: 'check', label: 'Marked', value: String(d.marked), sub: 'This term', color: Maple.successText, soft: Maple.successSoft, tile: Palette.green50, pill: Palette.green100, href: '/learn/assignments' },
    {
      key: 'classes',
      icon: 'calendar',
      label: wide ? 'Upcoming Classes' : 'Classes',
      value: String(d.upcoming),
      sub: 'This week',
      color: Maple.blue,
      soft: Palette.blue100,
      tile: Palette.indigo50,
      pill: Palette.indigo100,
      href: '/learn/live',
    },
  ];
}

export function Stats({ d, wide }: { d: D; wide: boolean }) {
  if (!wide) return <PhoneStats tiles={statTiles(d, false)} />;
  return (
    <Panel style={s.stats}>
      {statTiles(d, wide).map((t) => (
        <Tap key={t.key} onPress={() => go(t.href)} style={[s.stat, wide && s.statWide, { backgroundColor: t.soft }]}>
          <Icon name={t.icon} size={wide ? IconSize.feature : IconSize.standard} color={t.color} />
          <View style={s.statText}>
            <Type role="meta">
              {t.label}
            </Type>
            <Type role="kpi">{t.value}</Type>
            <Tinted role="meta" color={t.color}>
              {t.sub}
            </Tinted>
          </View>
        </Tap>
      ))}
    </Panel>
  );
}

/** The phone's four tiles, centred as Edwin drew them: icon, name, figure, and what the figure counts in a pill. */
function PhoneStats({ tiles }: { tiles: readonly StatTile[] }) {
  return (
    <Panel style={s.phoneStats}>
      {tiles.map((t) => (
        <Tap key={t.key} onPress={() => go(t.href)} style={[s.phoneStat, { backgroundColor: t.tile }]}>
          <Icon name={t.icon} size={IconSize.section} color={t.color} />
          <Type role="label" lines={1} style={s.centred}>
            {t.label}
          </Type>
          <Type role="kpi" lines={1} style={s.centred}>
            {t.value}
          </Type>
          <View style={[s.phonePill, { backgroundColor: t.pill }]}>
            <Tinted role="meta" color={t.color} lines={1}>
              {t.sub}
            </Tinted>
          </View>
        </Tap>
      ))}
    </Panel>
  );
}

export function WorkCard({ d, wide }: { d: D; wide: boolean }) {
  return (
    <Panel style={s.fill}>
      <PanelHead title={wide ? 'My Learning' : 'My Assignments'} icon="clipboard" link={{ label: wide ? 'View all assignments' : 'View all', href: '/learn/assignments' }} />
      {d.work.length === 0 ? (
        <Type role="bodySecondary">No assignments yet. Work your teachers set appears here.</Type>
      ) : (
        d.work.map((w) => (
          <Tap key={w.id} onPress={() => go(w.href)} style={s.row} hoverStyle={s.rowHover}>
            <Icon name="clipboard" size={IconSize.standard} color={Maple.secondary} />
            <View style={s.rowText}>
              <Type role="label">
                {w.title}
              </Type>
              {w.due ? <Type role="meta">{w.due}</Type> : null}
            </View>
            <WorkChip state={w.state} />
          </Tap>
        ))
      )}
    </Panel>
  );
}

interface LiveProps {
  d: D;
  onJoin: (live: DashboardLive) => void;
}

export function LiveCard({ d, onJoin }: LiveProps) {
  const live = d.live;
  return (
    <Panel style={s.fill}>
      <PanelHead title="Next Live Class" icon="live" link={{ label: 'View schedule', href: '/learn/live' }} />
      {live ? (
        <View style={s.liveBox}>
          {d.liveArt ? <Image source={d.liveArt} decorative style={s.liveArt} contentFit="cover" /> : null}
          <LinearGradient colors={HERO_FADE} locations={[0.35, 0.6, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          <View style={s.liveText}>
            <Type role="cardTitle" tone="onDark" lines={2}>
              {live.title}
            </Type>
            <LiveLine icon="calendar" text={live.day} />
            <LiveLine icon="clock" text={live.time} />
            <LiveLine icon="person" text={live.teacher} />
            <View style={s.liveButton}>
              <Button label={live.joinable ? 'Join Class' : 'View Class'} variant="secondary" size="compact" icon="play" onPress={() => onJoin(live)} />
            </View>
          </View>
        </View>
      ) : (
        <Type role="bodySecondary">No live classes are coming up. Your timetable shows the next ones as they are set.</Type>
      )}
    </Panel>
  );
}

function LiveLine({ icon, text }: { icon: IconName; text: string }) {
  if (!text) return null;
  return (
    <View style={s.liveLine}>
      <Icon name={icon} size={IconSize.inline} color={Maple.white} />
      <Type role="meta" tone="onDark">
        {text}
      </Type>
    </View>
  );
}

export function SubjectsCard({ d, wide }: { d: D; wide: boolean }) {
  const tiles = d.subjects.map((sub) => {
    const look = subjectLook(sub.subject);
    return (
      <Tap
        key={sub.subject}
        role="link"
        label={`Open ${sub.subject} subject resources`}
        onPress={() => go(subjectHrefFor(sub.subject))}
        style={[s.subject, wide ? s.subjectWide : s.subjectPhone]}
        hoverStyle={s.rowHover}>
        <IconDisc icon={look.icon} color={look.color} soft={look.soft} />
        <Type role="meta">
          {sub.subject}
        </Type>
        <Type role="meta" style={s.subjectScore}>
          {sub.topicsTotal ? `${sub.topicsDone ?? 0}/${sub.topicsTotal} topics · ${sub.score}%` : `${sub.score}%`}
        </Type>
        <Bar value={sub.score} color={look.color} label={`${sub.subject}, ${sub.score}%`} />
      </Tap>
    );
  });
  return (
    <Panel style={wide && s.subjectsCard}>
      <PanelHead title="My Subjects" icon="layers" link={{ label: 'All subjects', href: '/learn/subjects' }} />
      {d.subjects.length === 0 ? (
        <Type role="bodySecondary">Your subjects appear here once a teacher marks your work.</Type>
      ) : wide ? (
        <View style={s.subjects}>{tiles}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.subjectsRow} focusable role="region" accessibilityLabel="My Subjects">
          {tiles}
        </ScrollView>
      )}
    </Panel>
  );
}

export function ReadingCard({ d }: { d: D }) {
  const r = d.reading;
  if (!r) return null;
  const about = [r.subject, r.topic].filter(Boolean).join(' • ');
  return (
    <Panel style={s.reading}>
      <PanelHead title="Continue Reading" icon="book" link={{ label: 'Open', href: r.href }} />
      <Tap onPress={() => go(r.href)} label={`Continue reading ${r.title}`} style={s.readingRow}>
        {r.cover ? <Image source={r.cover} decorative style={s.cover} contentFit="cover" /> : <IconDisc icon="book" color={Maple.blue} soft={Maple.blueSoft} size={64} />}
        <View style={s.rowText}>
          <Type role="cardTitle" lines={2}>
            {r.title}
          </Type>
          {about ? <Type role="meta">{about}</Type> : null}
          <View style={s.barRow}>
            <View style={s.fill}>
              <Bar value={r.percent} label={`${r.title}, ${r.percent}% read`} />
            </View>
            <Type role="label">{`${r.percent}%`}</Type>
          </View>
        </View>
      </Tap>
    </Panel>
  );
}

export function RecordedCard({ d }: { d: D }) {
  if (d.recorded.length === 0) return null;
  return (
    <Panel>
      <PanelHead title="Continue Watching" icon="play" link={{ label: 'View all', href: '/learn/lessons' }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.recordedRow}>
        {d.recorded.map((r) => (
          <Tap key={r.id} onPress={() => go(r.href)} label={`Watch ${r.title}, ${r.length}`} style={s.recorded}>
            <View style={s.thumb}>
              {r.picture ? (
                <Image source={r.picture} decorative style={s.thumbPicture} contentFit="cover" />
              ) : (
                <IconDisc icon={subjectLook(r.subject).icon} color={subjectLook(r.subject).color} soft={subjectLook(r.subject).soft} />
              )}
              <View style={s.length}>
                <Icon name="playFill" size={10} color={Maple.white} />
                <Type role="meta" tone="onDark">
                  {r.length}
                </Type>
              </View>
            </View>
            <Type role="label" lines={2}>
              {r.title}
            </Type>
            <Type role="meta" lines={1}>
              {[r.subject, r.level].filter(Boolean).join(' • ')}
            </Type>
          </Tap>
        ))}
      </ScrollView>
    </Panel>
  );
}

const THUMB_WIDTH = 168;
const THUMB_HEIGHT = 96;

const s = StyleSheet.create({
  fill: { flex: 1 },
  hero: { minHeight: 220, justifyContent: 'center', borderRadius: Radii.panel, overflow: 'hidden', backgroundColor: Maple.navyDeep },
  heroWide: { minHeight: 272 },
  heroPhoto: { position: 'absolute', top: 0, right: 0, bottom: 0, width: '55%' },
  heroPhotoWide: { width: '50%' },
  heroText: { gap: Space.xs, maxWidth: '72%', padding: Space.lg },
  heroTextWide: { maxWidth: '58%', padding: Space.xxxl },
  heroButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, marginTop: Space.sm },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, padding: Space.xs },
  stat: { flexGrow: 1, flexBasis: '22%', minWidth: 72, gap: Space.xxs, padding: Space.xs, borderRadius: Radii.card },
  statWide: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md, minWidth: 180, padding: Space.md },
  statText: { flexShrink: 1 },
  phoneStats: { flexDirection: 'row', gap: Space.xs, padding: Space.xs },
  phoneStat: { flex: 1, minWidth: 0, alignItems: 'center', gap: Space.xxs, paddingVertical: Space.sm, paddingHorizontal: Space.xxs, borderRadius: Radii.panel },
  phonePill: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: Space.xxs, borderRadius: Radii.pill },
  centred: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border },
  rowHover: { backgroundColor: Maple.blueSoft },
  rowText: { flex: 1, gap: 2 },
  liveBox: { minHeight: 180, borderRadius: Radii.card, overflow: 'hidden', backgroundColor: Maple.navyDeep },
  liveArt: { position: 'absolute', top: 0, right: 0, bottom: 0, width: '60%' },
  liveText: { gap: Space.xxs, maxWidth: '80%', padding: Space.md },
  liveLine: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  liveButton: { flexDirection: 'row', marginTop: Space.xs },
  subjects: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  subjectsRow: { gap: Space.xs },
  subjectsCard: { flexGrow: 2, flexBasis: 0, minWidth: 420 },
  subject: { alignItems: 'center', gap: Space.xxs, padding: Space.xs, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border },
  subjectWide: { flexGrow: 1, flexBasis: 0, minWidth: 96 },
  subjectPhone: { width: 104 },
  subjectScore: { alignSelf: 'flex-end' },
  reading: { flexGrow: 1, flexBasis: 0, minWidth: 300 },
  readingRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  cover: { width: 72, height: 96, borderRadius: Radii.control },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginTop: Space.xs },
  recordedRow: { gap: Space.sm },
  recorded: { width: THUMB_WIDTH, gap: Space.xxs },
  thumb: { width: THUMB_WIDTH, height: THUMB_HEIGHT, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Maple.blueSoft },
  thumbPicture: { width: THUMB_WIDTH, height: THUMB_HEIGHT },
  length: {
    position: 'absolute',
    right: Space.xxs,
    bottom: Space.xxs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: Space.xxs,
    borderRadius: Radii.control,
    backgroundColor: Overlay.tint0B1A3FA75,
  },
});
