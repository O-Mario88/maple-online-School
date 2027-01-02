import { Image, type Picture } from '@/components/picture';
import { router } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageButton } from '@/features/learner/activity/parts';
import { Bar } from '@/features/learner/dashboard/DashParts';
import type { IconName } from '@/lib/icons';

import { Face } from './SquadChat';
import { NOBODY_MODERATES, resourceHref, type Room, type Notice, type SquadState, type SquadTab, TABS } from './useSquad';
import { Maple } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Palette } from '@/constants/palette';
import { usePageTitle } from '@/components/ui';

const INK = Maple.navy;
const NAVY = Maple.blueHover;
const BODY = Maple.body;
const BLUE = Maple.blue;
const GREEN = Maple.successText;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
/** What a screen reader says of each day of the streak. */
const DAY_WORDS = { done: 'done', today: 'today, not yet', missed: 'missed', next: 'still to come' } as const;
const TAB_ICON: Record<SquadTab, IconName> = { Overview: 'grid', Chat: 'chat', 'Study Sessions': 'calendar', Resources: 'folder', Tasks: 'check', Members: 'people', Settings: 'settings', 'Discover Squads': 'search' };

export const invite = (s: SquadState) =>
  Share.share({ message: `Join my study squad "${s.squad.name}" on Maple with the code ${s.squad.code}. A teacher moderates the chat.` }).catch(() => undefined);

export function CardHead({ icon, title, right }: { icon?: Picture; title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.cardHead}>
      {icon ? <Image decorative source={icon} style={styles.cardIcon} contentFit="contain" /> : null}
      <Text style={styles.cardTitle}>{title}</Text>
      <View style={styles.flex} />
      {right}
    </View>
  );
}

export function Hero({ room, s, phone = false }: { room: Room; s: SquadState; phone?: boolean }) {
  const titleType = usePageTitle();
  const [menu, setMenu] = useState(false);
  return (
    <View style={[styles.hero, phone && styles.heroP]}>
      {phone ? null : <Image source={room.icons.hero} style={[styles.fill, styles.heroImage]} contentFit="cover" contentPosition="right" accessibilityLabel="A group of learners on a mountain top with a flag" />}
      <View style={styles.heroRow}>
        <View style={[styles.heroIcon, phone && styles.heroIconP]}>
          <Icon name="people" size={phone ? 22 : 30} color={Maple.surface} />
        </View>
        <View style={styles.flex}>
          <Text style={[styles.heroTitle, phone && styles.heroTitleP, titleType]} {...PAGE_TITLE}>
            {s.squad.name}
          </Text>
          <Text style={[styles.heroMeta, phone && styles.heroMetaP]}>{`${s.squad.members.length} members  •  ${s.squad.level}  •  ${s.squad.subject}`}</Text>
          {phone ? null : <Text style={styles.heroText}>{s.squad.tagline}</Text>}
        </View>
        {phone ? null : (
          <View style={styles.heroBtns}>
            {s.canInvite ? (
              <Pressable style={styles.inviteBtn} onPress={() => invite(s)} accessibilityRole="button">
                <Icon name="people" size={15} color={BLUE} />
                <Text style={styles.inviteText}>Invite</Text>
              </Pressable>
            ) : null}
            <View>
              <Pressable style={styles.moreBtn} onPress={() => setMenu(!menu)} accessibilityRole="button" accessibilityLabel="Squad options" accessibilityState={{ expanded: menu }}>
                <Icon name="more" size={16} color={INK} />
              </Pressable>
              {menu ? (
                <View style={styles.menu}>
                  {(['Settings', 'Members'] as const).map((t) => (
                    <Pressable
                      key={t}
                      style={styles.menuItem}
                      onPress={() => {
                        s.setTab(t);
                        setMenu(false);
                      }}
                      accessibilityRole="menuitem">
                      <Text style={styles.menuText}>{t === 'Settings' ? 'Squad settings' : 'See members'}</Text>
                    </Pressable>
                  ))}
                  <Pressable
                    style={styles.menuItem}
                    onPress={() => {
                      setMenu(false);
                      void s.report();
                    }}
                    accessibilityRole="menuitem">
                    <Text style={styles.menuText}>Report a problem</Text>
                  </Pressable>
                  {s.canLeave ? (
                    <Pressable
                      style={styles.menuItem}
                      onPress={() => {
                        setMenu(false);
                        s.askToLeave(true);
                      }}
                      accessibilityRole="menuitem">
                      <Text style={styles.menuText}>Leave the squad</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          </View>
        )}
      </View>
      {phone ? (
        <View style={styles.heroFoot}>
          <View style={styles.faces}>
            {s.squad.members.slice(0, 4).map((id, i) => (
              <View key={id} style={[styles.faceRing, i > 0 && styles.faceOverlap]}>
                <Face s={s} id={id} size={30} />
              </View>
            ))}
            {s.squad.members.length > 4 ? <Text style={styles.morePeople}>{`+${s.squad.members.length - 4}`}</Text> : null}
          </View>
          {s.canInvite ? (
            <Pressable style={styles.inviteBtnP} onPress={() => invite(s)} accessibilityRole="button">
              <Icon name="people" size={15} color={Maple.surface} />
              <Text style={styles.inviteTextP}>Invite</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function Tabs({ s, phone = false }: { s: SquadState; phone?: boolean }) {
  const list: readonly SquadTab[] = phone ? ['Overview', 'Chat', 'Tasks', 'Members', 'Discover Squads'] : TABS;
  const row = useRef<ComponentRef<typeof ScrollView>>(null);
  const last = s.tab === list[list.length - 1];
  // The last tab is also opened from the menu and from a link, when it may stand outside a phone's width.
  useEffect(() => {
    if (last) row.current?.scrollToEnd({ animated: false });
  }, [last]);
  return (
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.tabs, phone && styles.tabsP]} style={styles.tabsBar} accessibilityRole="tablist">
      {list.map((t) => {
        const on = s.tab === t;
        return (
          <Pressable key={t} style={[styles.tab, on && styles.tabOn, phone && styles.tabP]} onPress={() => s.setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Icon name={TAB_ICON[t]} size={phone ? 13 : 15} color={on ? BLUE : BODY} />
            <Text style={[styles.tabText, on && styles.tabTextOn, phone && styles.tabTextP]}>{t}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function GoalCard({ room, s, phone = false }: { room: Room; s: SquadState; phone?: boolean }) {
  const g = s.squad.goal;
  return (
    <View style={[styles.card, styles.goal]}>
      <View style={styles.goalTop}>
        <Image decorative source={room.icons.target} style={phone ? styles.targetP : styles.target} contentFit="contain" />
        <View style={styles.flex}>
          <Text style={styles.goalTitle}>Weekly Squad Goal</Text>
          <Text style={styles.goalSub}>{g.label}</Text>
        </View>
        <View style={styles.daysLeft}>
          <Icon name="calendar" size={12} color={Maple.blue} />
          <Text style={styles.daysLeftText}>{g.daysLeft === 1 ? '1 day left' : `${g.daysLeft} days left`}</Text>
        </View>
      </View>
      <View style={styles.goalBarRow}>
        <View style={styles.flex}>
          <Bar testID="goal-bar" value={g.done / g.target} color={Maple.successText} track={Maple.blueSelected} height={phone ? 7 : 12} />
          {phone ? null : <Text style={styles.goalCount}>{`${g.done} / ${g.target}`}</Text>}
        </View>
        {phone ? (
          <Text style={styles.goalCountP}>{`${g.done} / ${g.target}`}</Text>
        ) : (
          <View style={styles.faces}>
            {s.squad.members.slice(0, 3).map((id, i) => (
              <View key={id} style={[styles.faceRing, i > 0 && styles.faceOverlap]}>
                <Face s={s} id={id} size={24} />
              </View>
            ))}
            {s.squad.members.length > 3 ? <Text style={styles.moreSmall}>{`+${s.squad.members.length - 3}`}</Text> : null}
          </View>
        )}
      </View>
      <View style={styles.goalFoot}>
        <Text style={[styles.goalMine, phone && styles.flex]}>
          {"You've done "}
          <Text style={styles.bold}>{g.mine}</Text>
          {` question${g.mine === 1 ? '' : 's'} this week${phone ? '!' : '. Keep going!'}`}
        </Text>
        {phone ? (
          <Pressable onPress={s.practise} accessibilityRole="link" accessibilityLabel="Add practice" hitSlop={8}>
            <Icon name="chevronRight" size={16} color={BLUE} />
          </Pressable>
        ) : (
          <Pressable style={styles.primary} onPress={s.practise} accessibilityRole="button">
            <Text style={styles.primaryText}>Add Practice</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function StreakCard({ room, s }: { room: Room; s: SquadState }) {
  const [open, setOpen] = useState(false);
  const done = s.squad.streak.week.filter((d) => d === 'done').length;
  return (
    <View style={[styles.card, styles.streak]}>
      <View style={styles.streakTop}>
        <Image decorative source={room.icons.flame} style={styles.flame} contentFit="contain" />
        <View style={styles.flex}>
          <Text style={styles.goalTitle}>Squad Streak</Text>
          <Text style={styles.streakDays}>{s.squad.streak.days === 1 ? '1 day' : `${s.squad.streak.days} days`}</Text>
          <Text style={styles.streakSub}>{s.squad.streak.days > 0 ? 'Great consistency, squad!' : 'Practise together to start one.'}</Text>
        </View>
        <Pressable style={styles.chev} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel="How the streak works" accessibilityState={{ expanded: open }}>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={15} color={BLUE} />
        </Pressable>
      </View>
      {open ? <Text style={styles.streakHelp}>{`The streak grows each day at least half the squad practises. ${done} days done this week; today still counts until midnight.`}</Text> : null}
      <View style={styles.week}>
        {s.squad.streak.week.map((d, i) => (
          <View key={DAYS[i]} style={styles.day} accessible accessibilityLabel={`${DAYS[i]}: ${DAY_WORDS[d]}`}>
            <View style={[styles.dayDot, d === 'done' && styles.dayDone, d === 'today' && styles.dayToday]}>{d === 'next' || d === 'missed' ? null : <Icon name="check" size={11} color={d === 'done' ? Maple.surface : Maple.blue} />}</View>
            <Text style={styles.dayName}>{DAYS[i]}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function Leaderboard({ room, s, limit }: { room: Room; s: SquadState; limit?: number }) {
  const [open, setOpen] = useState(false);
  const rows = limit ? s.board.slice(0, limit) : s.board;
  return (
    <View style={[styles.card, styles.board]}>
      <CardHead
        icon={room.icons.trophy}
        title="Leaderboard"
        right={
          <View>
            <Pressable style={styles.period} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
              <Text style={styles.periodText}>{s.period === 'week' ? 'This Week' : 'This Month'}</Text>
              <Icon name="chevronDown" size={12} color={INK} />
            </Pressable>
            {open ? (
              <View style={styles.periodMenu}>
                {(['week', 'month'] as const).map((p) => (
                  <Pressable
                    key={p}
                    style={styles.menuItem}
                    onPress={() => {
                      s.setPeriod(p);
                      setOpen(false);
                    }}
                    accessibilityRole="menuitem">
                    <Text style={styles.menuText}>{p === 'week' ? 'This Week' : 'This Month'}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        }
      />
      <View style={styles.rows}>
        {rows.map((r) => {
          const me = r.id === s.me;
          return (
            <View key={r.id} style={[styles.rankRow, me && styles.rankMe]} accessible accessibilityLabel={`${r.rank === null ? '' : `${r.rank}. `}${r.name}${me ? ' (you)' : ''}: ${r.score} questions`}>
              <View style={styles.rank}>
                {r.rank === 1 && s.board.length > 1 ? <Image decorative source={room.icons.medal} style={styles.medal} contentFit="contain" /> : r.rank === 3 ? <Image decorative source={room.icons.crown} style={styles.crown} contentFit="contain" /> : <Text style={[styles.rankText, me && styles.blue]}>{r.rank ?? '–'}</Text>}
              </View>
              <Face s={s} id={r.id} size={28} />
              <Text style={[styles.rankName, me && styles.rankNameMe]}>{me ? `${r.name} (You)` : r.name}</Text>
              <Text style={[styles.rankScore, r.rank === 1 && styles.gold, me && styles.blue]}>{r.score}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function Sessions({ room, s, limit }: { room: Room; s: SquadState; limit?: number }) {
  const list = limit ? s.squad.sessions.slice(0, limit) : s.squad.sessions;
  return (
    <View style={[styles.card, styles.pad]}>
      <CardHead icon={room.icons.calendar} title={limit === 1 ? 'Upcoming Study Session' : 'Upcoming Study Sessions'} right={limit ? null : <Pill label="See All" onPress={() => s.setTab('Study Sessions')} />} />
      {list.map((x, i) => (
        <View key={x.id} style={[styles.session, i > 0 && styles.divider]}>
          <Image decorative source={x.icon} style={styles.sessionIcon} contentFit="contain" />
          <View style={styles.flex}>
            <Text style={styles.when}>{x.way === 'written' ? `${x.when} · in writing` : x.when}</Text>
            <Text style={styles.sessionTitle}>{x.question || x.title}</Text>
            <View style={styles.going}>
              <View style={styles.faces}>
                {x.going.map((id, k) => (
                  <View key={id} style={[styles.faceRing, k > 0 && styles.faceOverlapS]}>
                    <Face s={s} id={id} size={22} />
                  </View>
                ))}
              </View>
              <Text style={styles.goingText}>{`${x.count} going`}</Text>
          {x.live ? (
            <Pressable style={styles.join} onPress={() => void s.join(x)} accessibilityRole="button" accessibilityLabel={`${x.call === false ? 'Answer' : 'Join'} ${x.title}`}>
              <Text style={styles.primaryText}>{x.call === false ? 'Answer' : 'Join'}</Text>
            </Pressable>
          ) : (
            <Pressable style={[styles.remind, s.reminded(x.id) && styles.remindOn]} onPress={() => void s.remind(x)} accessibilityRole="button" accessibilityState={{ selected: s.reminded(x.id) }}>
              <Text style={styles.remindText}>{s.reminded(x.id) ? 'Reminder set' : 'Remind Me'}</Text>
            </Pressable>
          )}
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

function Pill({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.pill} onPress={onPress} accessibilityRole="link">
      <Text style={styles.pillText}>{label}</Text>
    </Pressable>
  );
}

export function Resources({ room, s }: { room: Room; s: SquadState }) {
  return (
    <View style={[styles.card, styles.pad]}>
      <CardHead icon={room.icons.resources} title="Shared Resources" right={<Pill label="See All" onPress={() => s.setTab('Resources')} />} />
      <View style={styles.rows}>
        {s.squad.resources.map((r) => (
          <View key={r.id} style={styles.res}>
            <Image decorative source={room.resourceIcons[r.kind]} style={styles.resIcon} contentFit="contain" />
            <View style={styles.flex}>
              <Text style={styles.resTitle}>{r.title}</Text>
              <Text style={styles.resMeta}>{r.meta}</Text>
              <Text style={styles.resMeta}>{`Added by ${s.person(r.by).name}`}</Text>
            </View>
            <Pressable style={[styles.dl, s.downloaded(r.id) && styles.dlOn]} onPress={() => s.download(r.id, r.title)} accessibilityRole="button" accessibilityLabel={s.downloaded(r.id) ? `${r.title} saved` : `Download ${r.title}`}>
              <Icon name={s.downloaded(r.id) ? 'check' : 'download'} size={15} color={s.downloaded(r.id) ? GREEN : BLUE} />
            </Pressable>
            <Pressable onPress={() => router.push(resourceHref(r.id))} accessibilityRole="button" accessibilityLabel={`Open ${r.title}`} hitSlop={8}>
              <Icon name="more" size={15} color={BODY} />
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}

export function Tasks({ s }: { s: SquadState }) {
  return (
    <View style={[styles.card, styles.pad]}>
      <CardHead title="Squad Tasks" right={<Text style={styles.small}>{`${s.squad.tasks.filter((t) => s.taskDone(t.id)).length} of ${s.squad.tasks.length} done`}</Text>} />
      <View style={styles.rows}>
        {s.squad.tasks.map((t) => {
          const on = s.taskDone(t.id);
          return (
            <Pressable key={t.id} style={styles.task} onPress={() => void s.toggleTask(t.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
              <View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="check" size={12} color={Maple.surface} /> : null}</View>
              <View style={styles.flex}>
                <Text style={[styles.taskTitle, on && styles.taskDone]}>{t.title}</Text>
                <Text style={styles.resMeta}>{[t.who, on ? 'Done' : t.due && `Due ${t.due}`].filter(Boolean).join(' • ')}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Members({ s }: { s: SquadState }) {
  return (
    <View style={[styles.card, styles.pad]}>
      <CardHead title={`Members (${s.members.length} of ${s.squad.max ?? 8})`} right={s.canInvite ? <Pill label="Invite" onPress={() => invite(s)} /> : undefined} />
      <View style={styles.memberGrid}>
        {s.members.map((m) => (
          <View key={m.id} style={styles.member}>
            <Face s={s} id={m.id} size={44} />
            <Text style={styles.memberName}>{m.id === s.me ? `${m.name} (You)` : m.name}</Text>
            {s.squad.roles?.[m.id] ? <Text style={styles.resMeta}>{s.squad.roles[m.id]}</Text> : null}
            {s.squad.offBoard?.includes(m.id) ? null : <Text style={styles.resMeta}>{`${m.scores.week} questions this week`}</Text>}
          </View>
        ))}
      </View>
      <Text style={styles.small}>{[s.squad.max ? `This squad holds up to ${s.squad.max} learners.` : 'Squads hold 5 to 8 learners.', s.squad.moderator && `${s.squad.moderator} is the teacher moderator.`].filter(Boolean).join(' ')}</Text>
      {s.canLeave ? <PageButton look="quiet" label="Leave the squad" onPress={() => s.askToLeave(true)} /> : null}
    </View>
  );
}

export function Settings({ s }: { s: SquadState }) {
  const rows: readonly { key: Notice; label: string; hint: string }[] = [
    { key: 'chat', label: 'New chat messages', hint: s.real ? 'One quiet badge until you read them' : 'A quiet badge, no sound after 8 PM' },
    { key: 'sessions', label: 'Study session reminders', hint: s.real ? '15 minutes before each session you ask to be reminded of' : '15 minutes before each session' },
    { key: 'goal', label: 'Weekly goal summary', hint: 'Every Sunday evening' },
  ];
  return (
    <View style={[styles.card, styles.pad]}>
      <CardHead title="Squad Settings" />
      {rows.map((r) => {
        const v = s.notice(r.key);
        return (
          <Pressable key={r.key} style={styles.setting} onPress={() => void s.setNotice(r.key)} accessibilityRole="switch" accessibilityState={{ checked: v }}>
            <View style={styles.flex}>
              <Text style={styles.taskTitle}>{r.label}</Text>
              <Text style={styles.resMeta}>{r.hint}</Text>
            </View>
            <View style={[styles.switch, v && styles.switchOn]}>
              <View style={[styles.knob, v && styles.knobOn]} />
            </View>
          </Pressable>
        );
      })}
      <View style={styles.safety}>
        <Icon name="shield" size={16} color={GREEN} />
        <Text style={styles.safetyText}>{`${s.squad.moderator ? `Chat is moderated by ${s.squad.moderator}.` : NOBODY_MODERATES} Phone numbers, email addresses, outside links and unkind words are held back before they are posted.`}</Text>
      </View>
      {s.canInvite ? <Text style={styles.small}>{`Join code: ${s.squad.code}`}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  bold: { fontWeight: '700', color: INK },
  blue: { color: BLUE },
  gold: { color: Palette.orange700 },
  small: { fontSize: 11, color: BODY },
  hero: { height: 136, justifyContent: 'center', paddingHorizontal: 22, borderTopLeftRadius: 10, borderTopRightRadius: 10, backgroundColor: Maple.navy, zIndex: 1 },
  // The picture is cut to the corners, not the hero: its options open below it.
  heroImage: { borderTopLeftRadius: 10, borderTopRightRadius: 10 },
  heroP: { height: 'auto', gap: 14, padding: 14, borderRadius: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 18 },
  heroIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: Maple.blue },
  heroIconP: { width: 42, height: 42, borderRadius: 10 },
  heroTitle: { fontSize: 26, fontWeight: '700', color: Maple.surface, letterSpacing: -0.4 },
  heroTitleP: { fontSize: 17 },
  heroMeta: { marginTop: 6, fontSize: 14, color: Maple.blueSelected },
  heroMetaP: { marginTop: 4, fontSize: 11.5 },
  heroText: { marginTop: 12, fontSize: 12.5, lineHeight: 18, color: Maple.blueSelected },
  heroBtns: { flexDirection: 'row', gap: 10, marginRight: 270 },
  inviteBtn: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, borderRadius: 6, backgroundColor: Maple.surface },
  inviteText: { fontSize: 12.5, fontWeight: '600', color: BLUE },
  moreBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 6, backgroundColor: Maple.surface },
  menu: { position: 'absolute', top: 38, right: 0, width: 170, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, zIndex: 5 },
  menuItem: { height: 30, justifyContent: 'center', paddingHorizontal: 12 },
  menuText: { fontSize: 12, color: INK },
  heroFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inviteBtnP: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, borderRadius: 6, backgroundColor: Maple.blue },
  inviteTextP: { fontSize: 13, fontWeight: '600', color: Maple.surface },
  faces: { flexDirection: 'row', alignItems: 'center' },
  faceRing: { borderRadius: 20, borderWidth: 2, borderColor: Maple.surface },
  faceOverlap: { marginLeft: -8 },
  faceOverlapS: { marginLeft: -6 },
  morePeople: { marginLeft: -6, width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: Maple.surface, backgroundColor: Maple.blueSelected, fontSize: 11, fontWeight: '600', lineHeight: 26, color: NAVY, textAlign: 'center', overflow: 'hidden' },
  moreSmall: { marginLeft: -6, width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: Maple.surface, backgroundColor: Maple.blueSelected, fontSize: 10, fontWeight: '600', lineHeight: 22, color: NAVY, textAlign: 'center', overflow: 'hidden' },
  tabsBar: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: Maple.border, backgroundColor: Maple.surface },
  tabs: { gap: 4, paddingHorizontal: 14 },
  tabsP: { paddingHorizontal: 0 },
  tab: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabP: { paddingHorizontal: 9 },
  tabOn: { borderBottomColor: Maple.blue },
  tabText: { fontSize: 12.5, color: BODY },
  tabTextP: { fontSize: 11.5 },
  tabTextOn: { fontWeight: '600', color: BLUE },
  card: { borderRadius: 13, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pad: { padding: 14, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 3 },
  cardIcon: { width: 18, height: 18 },
  cardTitle: { fontSize: 13, fontWeight: '700', color: NAVY },
  goal: { gap: 12, padding: 14 },
  goalTop: { flexDirection: 'row', gap: 12 },
  target: { width: 36, height: 36 },
  targetP: { width: 30, height: 30 },
  goalTitle: { fontSize: 14, fontWeight: '700', color: NAVY },
  goalSub: { marginTop: 4, fontSize: 12, color: BODY },
  daysLeft: { height: 24, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, borderRadius: 6, backgroundColor: Maple.blueSoft },
  daysLeftText: { fontSize: 11, fontWeight: '500', color: INK },
  goalBarRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  goalCount: { marginTop: 6, fontSize: 12, color: INK, textAlign: 'center' },
  goalCountP: { fontSize: 12.5, fontWeight: '600', color: INK },
  goalFoot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  goalMine: { paddingHorizontal: 10, paddingVertical: 9, borderRadius: 6, backgroundColor: Maple.blueSoft, fontSize: 11, letterSpacing: -0.2, color: BODY, overflow: 'hidden' },
  primary: { height: 36, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 6, backgroundColor: Maple.blue },
  primaryText: { fontSize: 12.5, fontWeight: '600', color: Maple.surface },
  streak: { gap: 12, padding: 14 },
  streakTop: { flexDirection: 'row', gap: 10 },
  flame: { width: 30, height: 34 },
  streakDays: { fontSize: 22, fontWeight: '700', color: Maple.successText },
  chev: { position: 'absolute', top: 0, right: 0, width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: Maple.blueSoft },
  streakSub: { marginTop: 4, fontSize: 11, color: BODY },
  streakHelp: { fontSize: 11, lineHeight: 15, color: BODY },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 4 },
  dayDot: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1.5, borderColor: Maple.blueLine },
  dayDone: { borderColor: GREEN, backgroundColor: GREEN },
  dayToday: { borderColor: Maple.blueLine, backgroundColor: Maple.blueSelected },
  dayName: { fontSize: 9.5, color: BODY },
  board: { padding: 14, gap: 10 },
  period: { height: 26, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 5, borderWidth: 1, borderColor: Maple.blueLine },
  periodText: { fontSize: 11, color: INK },
  periodMenu: { position: 'absolute', top: 30, right: 0, width: 120, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  rows: { gap: 4 },
  rankRow: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6, borderRadius: 6 },
  rankMe: { backgroundColor: Maple.blueSoft },
  rank: { width: 26, alignItems: 'center' },
  medal: { width: 26, height: 20 },
  crown: { width: 18, height: 18 },
  rankText: { fontSize: 12.5, color: INK },
  rankName: { flex: 1, fontSize: 12, color: INK },
  rankNameMe: { fontWeight: '600', color: BLUE },
  rankScore: { fontSize: 12.5, fontWeight: '600', color: INK },
  session: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  divider: { paddingTop: 12, borderTopWidth: 1, borderTopColor: Maple.border },
  sessionIcon: { width: 28, height: 28, alignSelf: 'flex-start' },
  when: { fontSize: 10.5, color: BODY },
  sessionTitle: { marginTop: 3, fontSize: 12, fontWeight: '600', color: INK },
  // The button goes under the faces where the card is too narrow for both.
  going: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6 },
  goingText: { fontSize: 11, color: BODY },
  join: { marginLeft: 'auto', height: 30, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 6, backgroundColor: Maple.blue },
  remind: { marginLeft: 'auto', height: 30, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: Maple.blueLine },
  remindOn: { backgroundColor: Maple.blueSoft },
  remindText: { fontSize: 11.5, fontWeight: '600', color: BLUE },
  pill: { paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5, backgroundColor: Maple.blueSoft },
  pillText: { fontSize: 11, color: BLUE },
  res: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  resIcon: { width: 34, height: 34 },
  resTitle: { fontSize: 10.5, fontWeight: '600', color: INK, letterSpacing: -0.2 },
  resMeta: { marginTop: 1, fontSize: 10, color: BODY },
  dl: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 6, borderWidth: 1, borderColor: Maple.border },
  dlOn: { borderColor: Palette.green300e, backgroundColor: Maple.successSoft },
  task: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  box: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 5, borderWidth: 1.5, borderColor: Maple.faint },
  boxOn: { borderColor: GREEN, backgroundColor: GREEN },
  taskTitle: { fontSize: 12.5, fontWeight: '500', color: INK },
  taskDone: { color: BODY, textDecorationLine: 'line-through' },
  memberGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  member: { width: 150, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: Maple.border },
  memberName: { marginTop: 4, fontSize: 12, fontWeight: '600', color: INK },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  switch: { width: 38, height: 22, justifyContent: 'center', paddingHorizontal: 2, borderRadius: 11, backgroundColor: Maple.blueLine },
  switchOn: { backgroundColor: Maple.blue },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: Maple.surface },
  knobOn: { alignSelf: 'flex-end' },
  safety: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: 8, backgroundColor: Maple.successSoft },
  safetyText: { flex: 1, fontSize: 11.5, lineHeight: 16, color: Maple.successText },
});
