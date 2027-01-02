import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Avatar, Button, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { IconDisc, Panel } from '@/features/learner/home/DashboardKit';
import { useTeacherGo } from '@/features/teacher/frame/TeacherFrame';
import { PRACTICE_FROM } from '@/lib/bands';
import type { IconName } from '@/lib/icons';
import { useMakeTeamsMeeting } from '@/lib/lessons/queries';
import { recordRoomOpened } from '@/lib/lessons/room';
import { type Countdown, countdown } from '@/lib/teacher-home';
import { toast } from '@/lib/toast';

import type { TeacherDashboard, TeacherFlagged, Tone } from './dashboard';

const TICK_MS = 15_000;

/** Counts down to the next live class from its start timestamp. */
export function useNextClassCountdown(startsAtMs: number | null): Countdown | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startsAtMs === null) return;
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, [startsAtMs]);
  if (startsAtMs === null) return null;
  return countdown(startsAtMs, now);
}

export const ugx = (n: number, currency = 'UGX'): string => `${currency} ${n.toLocaleString('en-US')}`;

const TONE_LOOK: Readonly<Record<Tone, { bg: string; fg: string }>> = {
  red: { bg: Maple.errorSoft, fg: Maple.errorText },
  amber: { bg: Maple.warningSoft, fg: Maple.warningText },
  green: { bg: Maple.successSoft, fg: Maple.successText },
  blue: { bg: Maple.blueSelected, fg: Maple.blue },
};

/** Compact rounded status badge on the learner meta type scale. */
export function StatusPill({ label, tone, icon }: { label: string; tone: Tone; icon?: IconName }) {
  const look = TONE_LOOK[tone];
  return (
    <View style={[s.pill, { backgroundColor: look.bg }]}>
      {icon ? <Icon name={icon} size={12} color={look.fg} /> : null}
      <Text style={[TypeScale.meta, s.pillText, { color: look.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Card header matching /teach/earnings typography (bold cardTitle + 600-weight blue action link). */
export function CardHead({
  title,
  icon,
  iconColor = Maple.navy,
  linkLabel,
  onLink,
}: {
  title: string;
  icon: IconName;
  iconColor?: string;
  linkLabel?: string;
  onLink?: () => void;
}) {
  return (
    <View style={s.head}>
      <Icon name={icon} size={IconSize.standard} color={iconColor} />
      <Text style={[TypeScale.cardTitle, s.headTitle, s.fill]}>
        {title}
      </Text>
      {linkLabel && onLink ? (
        <Tap onPress={onLink} role="link" label={`${linkLabel}: ${title}`} style={s.headLink}>
          <Text style={[TypeScale.meta, s.headLinkText]}>{linkLabel}</Text>
          <Icon name="arrowRight" size={IconSize.inline} color={Maple.blue} />
        </Tap>
      ) : null}
    </View>
  );
}

/** The four headline stat tiles, styled to match the learner homepage's Stats panel. */
export function StatRow({ d, cd, wide }: { d: TeacherDashboard; cd: Countdown | null; wide: boolean }) {
  const go = useTeacherGo();
  const learnersDest = d.firstClassId !== null ? ({ pathname: '/learners/[id]', params: { id: String(d.firstClassId) } } as const) : 'analytics';
  const nextVal = !d.nextClass || !cd ? 'None' : cd.live ? 'Live now' : `in ${cd.minutes}m`;
  const nextSub = d.nextClass ? d.nextClass.subject : 'No class scheduled';
  const compactMoney =
    d.earnings.week >= 1_000_000
      ? `${d.earnings.currency} ${(d.earnings.week / 1_000_000).toFixed(1)}M`
      : d.earnings.week >= 1_000
        ? `${d.earnings.currency} ${Math.round(d.earnings.week / 1_000)}K`
        : ugx(d.earnings.week, d.earnings.currency);

  const tiles = [
    {
      key: 'next',
      icon: 'video' as IconName,
      label: wide ? 'Next Live Class' : 'Next Class',
      value: nextVal,
      sub: nextSub,
      color: Maple.blue,
      soft: Maple.blueSoft,
      onPress: () => go('/teach-live'),
    },
    {
      key: 'ungraded',
      icon: 'notes' as IconName,
      label: wide ? 'Ungraded Work' : 'To Grade',
      value: String(d.ungraded.count),
      sub: d.ungraded.overdue > 0 ? `${d.ungraded.overdue} overdue` : d.ungraded.count > 0 ? 'All on track' : 'Nothing to mark',
      color: d.ungraded.overdue > 0 ? Maple.errorText : Palette.orange700,
      soft: d.ungraded.overdue > 0 ? Maple.errorSoft : Palette.orange100,
      onPress: () => go('/teach/grading'),
    },
    {
      key: 'struggling',
      icon: 'people' as IconName,
      label: wide ? 'Flagged Students' : 'Need Help',
      value: String(d.struggling),
      sub: d.struggling > 0 ? 'Need support' : 'None flagged',
      color: Palette.orange700,
      soft: Palette.orange100,
      onPress: () => go(learnersDest),
    },
    {
      key: 'earnings',
      icon: 'wallet' as IconName,
      label: wide ? 'This Week’s Earnings' : 'This Week',
      value: compactMoney,
      sub: d.earnings.changePct !== null ? `${d.earnings.changePct >= 0 ? '↑' : '↓'} ${Math.abs(d.earnings.changePct)}% vs last wk` : 'Ledger total',
      color: Maple.successText,
      soft: Maple.successSoft,
      onPress: () => go('/teach/earnings'),
    },
  ];

  return (
    <Panel style={s.stats}>
      {tiles.map((t) => (
        <Tap key={t.key} onPress={t.onPress} style={[s.stat, wide && s.statWide, { backgroundColor: t.soft }]}>
          <Icon name={t.icon} size={wide ? IconSize.feature : IconSize.standard} color={t.color} />
          <View style={s.statText}>
            <Text style={[TypeScale.meta, s.kpiLabel]}>
              {t.label}
            </Text>
            <Text style={[TypeScale.cardTitle, s.kpiValue]} numberOfLines={1}>
              {t.value}
            </Text>
            <Text style={[TypeScale.meta, s.kpiSub, { color: t.color }]}>
              {t.sub}
            </Text>
          </View>
        </Tap>
      ))}
    </Panel>
  );
}

/** Opens the live meeting link if present, otherwise navigates to Live Classes. */
async function openClassRoom(link: string, session: number | null, fallback: () => void) {
  if (link && /^https?:\/\//i.test(link)) {
    recordRoomOpened(session);
    try {
      await Linking.openURL(link);
      return;
    } catch {
      // Fall back to in-app live classes page when external open is unavailable.
    }
  }
  fallback();
}

/** Copies the live room join link to clipboard on web or opens it when unavailable. */
async function copyJoinLink(link: string) {
  if (!link) return;
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(link);
      toast('Join link copied.');
      return;
    } catch {
      // Clipboard blocked in non-HTTPS context.
    }
  }
  await Linking.openURL(link).catch(() => {});
}

/** The next live class card with countdown, real launch action and schedule link. */
export function NextLiveClass({ d, cd, wide }: { d: TeacherDashboard; cd: Countdown | null; wide: boolean }) {
  const go = useTeacherGo();
  const teams = useMakeTeamsMeeting();
  const c = d.nextClass;
  const liveLabel = !cd ? 'Scheduled' : cd.live ? 'Live now' : `Live ${cd.label}`;

  return (
    <Panel style={s.cardFill}>
      <CardHead title="Next Live Class" icon="live" linkLabel={wide ? 'View Schedule' : 'View All'} onLink={() => go('/teach/calendar')} />
      {!c ? (
        <View style={s.emptyBox}>
          <Type role="bodySecondary">No upcoming live classes scheduled yet. Schedule a lesson or open class to see it here.</Type>
          <View style={s.emptyAction}>
            <Button label="Open Live Classes" size="compact" variant="secondary" onPress={() => go('/teach-live')} />
          </View>
        </View>
      ) : (
        <>
          <View style={s.nextBox}>
            {wide ? <IconDisc icon="video" color={Maple.blue} soft={Maple.blueSoft} size={40} /> : null}
            <View style={s.fill}>
              <View style={s.nextTitleRow}>
                <Type role="cardTitle" style={s.shrink} lines={2}>
                  {c.subject}
                </Type>
                <StatusPill label={liveLabel} tone="green" icon="live" />
              </View>
              <MetaLine icon="calendar" text={c.dayLabel} />
              <MetaLine icon="clock" text={c.timeRange} />
              <MetaLine icon="people" text={wide ? `${c.enrolled} students enrolled` : `${c.enrolled} students · ${c.shortTopic}`} />
              {wide && c.topic && c.topic !== c.subject ? (
                <Type role="meta" lines={2} style={s.topic}>
                  {`Topic: ${c.topic}`}
                </Type>
              ) : null}
            </View>
            {c.thumb ? (
              <Image
                source={c.thumb}
                style={wide ? s.thumbWide : s.thumbPhone}
                contentFit="cover"
                accessibilityLabel={`${c.subject} preview`}
              />
            ) : null}
          </View>
          <View style={s.nextActions}>
            <Button
              label="Launch Room"
              icon="send"
              size="compact"
              onPress={() => void openClassRoom(c.meetingLink, c.liveSessionId, () => go('/teach-live'))}
            />
            {wide ? (
              <Button label="View Classes" variant="secondary" size="compact" onPress={() => go('/teach/class-spaces')} />
            ) : null}
            {wide && c.meetingLink ? (
              <Button label="Copy Link" variant="ghost" size="compact" icon="link" onPress={() => void copyJoinLink(c.meetingLink)} />
            ) : null}
            {c.teamsSessionId !== null ? (
              <Button
                label="Make Teams meeting"
                variant="secondary"
                size="compact"
                icon="video"
                busy={teams.isPending}
                onPress={() => teams.mutate(c.teamsSessionId as number)}
              />
            ) : null}
          </View>
        </>
      )}
    </Panel>
  );
}

function MetaLine({ icon, text }: { icon: 'calendar' | 'clock' | 'people'; text: string }) {
  if (!text) return null;
  return (
    <View style={s.metaLine}>
      <Icon name={icon} size={IconSize.inline} color={Maple.secondary} />
      <Type role="meta" style={s.fill}>
        {text}
      </Type>
    </View>
  );
}

/** Today's Action Queue: the highest-priority jobs needing the teacher right now. */
export function ActionQueue({ d, wide }: { d: TeacherDashboard; wide: boolean }) {
  const go = useTeacherGo();
  const items = wide ? d.queue : d.queue.slice(0, 3);
  return (
    <Panel style={s.cardFill}>
      <CardHead
        title={wide ? 'Today’s Action Queue' : 'Action Queue'}
        icon="clipboard"
        linkLabel={d.queueTotal > 0 ? `View All (${d.queueTotal})` : undefined}
        onLink={d.queueTotal > 0 ? () => go('/teach/grading') : undefined}
      />
      {items.length === 0 ? (
        <Type role="bodySecondary">You’re all caught up. Ungraded work, student messages and upcoming lessons appear here.</Type>
      ) : (
        <View style={s.list}>
          {items.map((q, i) => (
            <Tap
              key={q.id}
              style={[s.queueRow, i > 0 && s.divider]}
              hoverStyle={s.rowHover}
              onPress={() => go(q.go)}>
              <IconDisc icon={q.icon} color={q.color} soft={q.soft} size={36} />
              <View style={s.fill}>
                <Type role="label">
                  {wide ? q.title : (q.phoneTitle ?? q.title)}
                </Type>
                <Type role="meta">
                  {wide ? q.detail : q.phoneDetail}
                </Type>
              </View>
              <StatusPill label={q.tag} tone={q.tone} />
              <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
            </Tap>
          ))}
        </View>
      )}
    </Panel>
  );
}

/** Flagged students with one-tap persisted intervention (POST /api/v1/teacher/home/intervene/). */
export function FlaggedStudents({
  d,
  busyIds,
  onIntervene,
  wide,
}: {
  d: TeacherDashboard;
  busyIds: ReadonlySet<number>;
  onIntervene: (f: TeacherFlagged) => void;
  wide: boolean;
}) {
  const go = useTeacherGo();
  const learnersDest = d.firstClassId !== null ? ({ pathname: '/learners/[id]', params: { id: String(d.firstClassId) } } as const) : 'analytics';
  const rows = wide ? d.flagged.slice(0, 5) : d.flagged.slice(0, 3);

  return (
    <Panel style={s.cardFill}>
      <CardHead
        title={wide ? `Flagged Students (${d.struggling})` : 'Flagged Students'}
        icon="alert"
        iconColor={Palette.orange600}
        linkLabel={d.struggling > 0 ? (wide ? 'View All' : 'See All') : undefined}
        onLink={d.struggling > 0 ? () => go(learnersDest) : undefined}
      />
      {rows.length === 0 ? (
        <Type role="bodySecondary">No students are currently flagged across your classes.</Type>
      ) : (
        <View style={s.list}>
          {rows.map((f, i) => {
            const scoreTone: Tone = f.score >= PRACTICE_FROM ? 'amber' : 'red';
            const busy = busyIds.has(f.studentId);
            const classHref = { pathname: '/learners/[id]', params: { id: String(f.classId) } } as const;
            return (
              <View key={`${f.classId}-${f.studentId}`} style={[s.flagRow, i > 0 && s.divider]}>
                {f.photo ? <Image source={f.photo} style={s.face} accessibilityLabel={f.name} /> : <Avatar name={f.name} size={36} />}
                <Tap style={s.fill} onPress={() => go(classHref)} hint="Opens their class">
                  <Text style={[TypeScale.label, s.rowTitle]}>
                    {f.name}
                  </Text>
                  <Text style={[TypeScale.meta, s.rowSub]}>
                    {wide ? `${f.course} · ${f.reason}` : f.course}
                  </Text>
                </Tap>
                <StatusPill label={`${f.score}%`} tone={scoreTone} />
                <Button
                  label={f.intervenedToday ? 'Sent' : busy ? 'Sending…' : 'Intervene'}
                  icon={f.intervenedToday ? 'check' : undefined}
                  variant={f.intervenedToday ? 'secondary' : 'primary'}
                  size="compact"
                  disabled={busy}
                  onPress={() => (f.intervenedToday ? go(classHref) : onIntervene(f))}
                />
              </View>
            );
          })}
        </View>
      )}
    </Panel>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  cardFill: { flex: 1, minWidth: 300 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  headTitle: { color: Maple.navy, fontWeight: '700', letterSpacing: -0.2 },
  headLink: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  headLinkText: { color: Maple.blue, fontWeight: '600' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    alignSelf: 'flex-start',
    paddingHorizontal: Space.xs,
    paddingVertical: 2,
    borderRadius: Radii.control,
  },
  pillText: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  kpiLabel: { color: Maple.secondary, fontWeight: '600' },
  kpiValue: { color: Maple.navy, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  kpiSub: { fontWeight: '600' },
  rowTitle: { color: Maple.navy, fontWeight: '600' },
  rowSub: { color: Maple.secondary },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, padding: Space.md },
  stat: {
    flex: 1,
    // Two side by side from a 375-wide phone up.
    minWidth: 144,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.card,
  },
  statWide: { minWidth: 190, padding: Space.md },
  statText: { flex: 1, minWidth: 0, gap: 2 },
  nextBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.subtle,
  },
  nextTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs, marginBottom: Space.xxs },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginTop: 2 },
  topic: { marginTop: Space.xs },
  thumbWide: { width: 112, height: 84, borderRadius: Radii.control },
  thumbPhone: { width: 84, height: 68, borderRadius: Radii.control },
  nextActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  emptyBox: { gap: Space.sm },
  emptyAction: { alignSelf: 'flex-start' },
  list: { gap: Space.xxs },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
  },
  rowHover: { backgroundColor: Maple.subtle },
  divider: { borderTopWidth: 1, borderTopColor: Maple.border },
  flagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.xs,
  },
  face: { width: 36, height: 36, borderRadius: Radii.pill },
});
