/**
 * The learner home's side column (and the phone's half-width cards): the term target, the learning
 * streak, school announcements, quick links and the latest achievement.
 */
import type { Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import type { IconName } from '@/lib/icons';

import { averageName, type LearnerDashboard, streakGoal, streakMessage } from './dashboard';
import { Bar, go, IconDisc, Panel, PanelHead, Tinted } from './DashboardKit';

type D = LearnerDashboard;

/** The streak's dots never run past this many. */
const MAX_DOTS = 10;

interface GoalProps {
  d: D;
  /** Opens the target sheet. */
  onEdit: () => void;
  /** The phone's half-width card, with the streak as a chip beneath. */
  compact?: boolean;
}

export function GoalCard({ d, onEdit, compact = false }: GoalProps) {
  return (
    <Panel style={compact && s.fill}>
      <View style={s.goalHead}>
        <Icon name="target" size={IconSize.standard} color={Maple.navy} />
        <Type role="cardTitle" style={s.fill}>
          My Learning Goal
        </Type>
        {d.goal !== null ? (
          <Tap onPress={onEdit} role="button" label="Edit your term target" style={s.edit}>
            <Tinted role="meta" color={Maple.blue}>
              Edit
            </Tinted>
            <Icon name="arrowRight" size={IconSize.inline} color={Maple.blue} />
          </Tap>
        ) : null}
      </View>
      {d.goal === null ? (
        <>
          <Type role="bodySecondary">{`Set the ${averageName(d)} you are aiming for, and watch how close you are.`}</Type>
          <View style={s.start}>
            <Button label="Set a target" size="compact" onPress={onEdit} />
          </View>
        </>
      ) : (
        <>
          <Tinted role="label" color={Maple.blue}>{d.own ? `Reach a practice average of ${d.goal}% or higher` : `Complete this term with ${d.goal}% or higher`}</Tinted>
          {d.progress !== null ? (
            <View style={s.barRow}>
              <View style={s.fill}>
                <Bar value={d.progress} label={`${d.own ? 'Practice' : 'Term'} average ${d.progress}% of a ${d.goal}% target`} />
              </View>
              <Type role="label">{`${d.progress}%`}</Type>
            </View>
          ) : (
            <Type role="meta">{`Your average shows here once ${d.own ? 'you finish an exercise or a paper' : 'a subject is marked'}.`}</Type>
          )}
        </>
      )}
      {compact ? (
        <Tap onPress={() => go('/learn/progress')} label={`${d.streak.days}-day streak`} style={s.streakChip}>
          <Icon name="flame" size={IconSize.standard} color={Palette.orange600} />
          <View style={s.fill}>
            <Tinted role="label" color={Palette.orange600}>{`${d.streak.days}-day streak`}</Tinted>
          </View>
          <Icon name="chevronRight" size={IconSize.inline} color={Palette.orange600} />
        </Tap>
      ) : null}
    </Panel>
  );
}

export function StreakCard({ d }: { d: D }) {
  const { target } = streakGoal(d.streak.days);
  const total = Math.min(target, MAX_DOTS);
  const filled = Math.min(total, Math.round((d.streak.days / target) * total));
  return (
    <View style={s.streak}>
      <View style={s.goalHead}>
        <Icon name="flame" size={IconSize.standard} color={Palette.orange600} />
        <Type role="cardTitle">Learning Streak</Type>
      </View>
      <Tinted role="kpi" color={Palette.orange600}>{`${d.streak.days} ${d.streak.days === 1 ? 'day' : 'days'}`}</Tinted>
      <Type role="bodySecondary">{streakMessage(d.streak)}</Type>
      <View style={s.dots} accessible accessibilityRole="image" accessibilityLabel={`${d.streak.days} of ${target} days`}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[s.dot, i < filled && s.dotOn]}>
            {i < filled ? <Icon name="check" size={12} color={Maple.white} /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

export function NoticesCard({ d }: { d: D }) {
  return (
    <Panel>
      <PanelHead title="Announcements" icon="megaphone" link={{ label: 'View all', href: '/inbox' }} />
      {d.notices.length === 0 ? (
        <Type role="bodySecondary">{d.own ? 'No announcements yet.' : 'No announcements from your school.'}</Type>
      ) : (
        d.notices.map((n) => (
          <Tap key={n.id} onPress={() => go(n.href)} style={s.notice} hoverStyle={s.hover}>
            <IconDisc icon={n.icon} color={Maple.blue} soft={Maple.blueSoft} size={36} />
            <View style={s.fill}>
              <Type role="label">
                {n.title}
              </Type>
              <Type role="meta">
                {n.detail}
              </Type>
            </View>
            <Type role="meta">{n.ago}</Type>
          </Tap>
        ))
      )}
    </Panel>
  );
}

interface QuickLink {
  icon: IconName;
  label: string;
  href: Href;
}

const DESK_LINKS: readonly QuickLink[] = [
  { icon: 'calendar', label: 'My Classes', href: '/learn/live' },
  { icon: 'download', label: 'Download Resources', href: '/learn/library' },
  { icon: 'help', label: 'Help Center', href: '/help' },
  { icon: 'headset', label: 'Contact Support', href: '/messages' },
];

const PHONE_LINKS: readonly QuickLink[] = [
  { icon: 'live', label: 'Live Classes', href: '/learn/live' },
  { icon: 'book', label: 'Library', href: '/learn/library' },
  { icon: 'download', label: 'Resources', href: '/learn/library' },
];

export function QuickLinks({ wide }: { wide: boolean }) {
  return (
    <Panel style={!wide && s.fill}>
      <PanelHead title="Quick Links" icon={wide ? 'link' : 'bolt'} iconColor={wide ? Maple.navy : Palette.orange500b} />
      {wide ? (
        DESK_LINKS.map((l) => (
          <Tap key={l.label} onPress={() => go(l.href)} role="link" label={l.label} style={s.quickRow} hoverStyle={s.hover}>
            <Icon name={l.icon} size={IconSize.standard} color={Maple.navy} />
            <Type role="label" style={s.fill}>
              {l.label}
            </Type>
            <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
          </Tap>
        ))
      ) : (
        <View style={s.quickTiles}>
          {PHONE_LINKS.map((l) => (
            <Tap key={l.label} onPress={() => go(l.href)} role="link" label={l.label} style={s.quickTile} hoverStyle={s.hover}>
              <Icon name={l.icon} size={IconSize.section} color={Maple.blue} />
              <Type role="meta">
                {l.label}
              </Type>
            </Tap>
          ))}
        </View>
      )}
    </Panel>
  );
}

/** The latest achievement; nothing while Maple has none to show. */
export function AchievementCard({ d }: { d: D }) {
  const a = d.achievement;
  if (!a) return null;
  return (
    <Panel style={s.fill}>
      <PanelHead title="My Achievements" icon="trophy" iconColor={Palette.orange500b} />
      <View style={s.badge}>
        <IconDisc icon="award" color={Palette.orange600} soft={Maple.white} />
        <View style={s.fill}>
          <Type role="label">{a.title}</Type>
          <Type role="meta">{a.detail}</Type>
        </View>
      </View>
    </Panel>
  );
}

const DOT = 24;

const s = StyleSheet.create({
  fill: { flex: 1 },
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  edit: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  start: { flexDirection: 'row' },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  streakChip: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, padding: Space.xs, borderRadius: Radii.control, backgroundColor: Palette.orange100 },
  streak: { gap: Space.xs, padding: Space.lg, borderRadius: Radii.panel, backgroundColor: Palette.orange100 },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xxs },
  dot: { width: DOT, height: DOT, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Maple.white },
  dotOn: { backgroundColor: Maple.success },
  notice: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xxs },
  hover: { backgroundColor: Maple.blueSoft },
  quickRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  quickTiles: { flexDirection: 'row', gap: Space.xs },
  quickTile: { flex: 1, alignItems: 'center', gap: Space.xxs, paddingVertical: Space.sm, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border },
  badge: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.sm, borderRadius: Radii.card, backgroundColor: Palette.orange100 },
});
