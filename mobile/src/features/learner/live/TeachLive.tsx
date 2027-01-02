import { type ReactNode, useMemo } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { useShell, usePageTitle } from '@/components/ui';
import { MAIN_ID } from '@/components/shell/skip-target';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { lessonWhen, upcomingLessons } from '@/lib/lessons/lessons';
import { groupSessions, type LiveSession } from '@/lib/lessons/live';
import { LiveClassAttendance } from '@/features/live-attendance/LiveClassAttendance';
import { useLessons, useLiveSessions, useMakeTeamsMeeting, useOpenLiveRoom } from '@/lib/lessons/queries';
import { isStaff } from '@/lib/roles';
import { toast } from '@/lib/toast';
import { useRescueBookings } from '@/lib/tutoring/queries';
import { teachingFrom } from '@/lib/tutoring/teaching';

import { TeachPanel } from './TeachPanel';
import { TeachTutoring } from './TeachTutoring';
import { Maple } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';

const INK = Maple.navy;
const BODY = Maple.body;
const BLUE = Maple.blue;
const RED = Maple.error;
const LINE = Maple.border;

async function openLink(href: string) {
  try {
    await Linking.openURL(href);
  } catch {
    toast('Could not open the meeting on this device.');
  }
}

const PROVIDER_NAMES: Record<LiveSession['provider'], string> = { google_meet: 'Google Meet', zoom: 'Zoom', microsoft_teams: 'Microsoft Teams' };
const provider = (s: LiveSession) => PROVIDER_NAMES[s.provider];
const when = (s: LiveSession) => (s.scheduled_start ? lessonWhen(s.scheduled_start) : 'Time to be set');

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.h2} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function LiveNow({ s }: { s: LiveSession }) {
  const room = useOpenLiveRoom();
  return (
    <View style={styles.liveCard}>
      <View style={styles.liveTop}>
        <Text style={styles.liveBadge}>● LIVE</Text>
        <Text style={styles.liveMeta}>{provider(s)}</Text>
      </View>
      <Text style={styles.liveTitle}>{s.title}</Text>
      <Text style={styles.liveMeta}>{[s.hostName, `${s.duration_minutes} min`].filter(Boolean).join(' · ')}</Text>
      <Pressable style={styles.join} onPress={() => void room.open(s.id)} disabled={room.busy} accessibilityRole="button" accessibilityLabel={`Join Class: ${s.title}`} accessibilityState={{ busy: room.busy }}>
        <Icon name="live" size={16} color={BLUE} />
        <Text style={styles.joinText}>Join Class</Text>
      </Pressable>
    </View>
  );
}

/** For the class's staff: has Maple make the session's Microsoft Teams meeting (recorded, register filled after). */
function MakeTeamsMeeting({ s }: { s: LiveSession }) {
  const teams = useMakeTeamsMeeting();
  return (
    <Pressable
      style={styles.outline}
      onPress={() => teams.mutate(s.id)}
      disabled={teams.isPending}
      accessibilityRole="button"
      accessibilityLabel={`Make Teams meeting: ${s.title}`}
      accessibilityState={{ busy: teams.isPending }}
    >
      <Text style={styles.outlineText}>Make Teams meeting</Text>
    </Pressable>
  );
}

function SessionRow({ s, replay, staff = false }: { s: LiveSession; replay?: string; staff?: boolean }) {
  return (
    <View style={styles.rowItem}>
      <View style={styles.iconBox}>
        <Icon name={replay ? 'play' : 'calendar'} size={18} color={BLUE} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.rowTitle}>{s.title}</Text>
        <Text style={styles.muted}>{[when(s), s.hostName, provider(s)].filter(Boolean).join(' · ')}</Text>
      </View>
      {replay ? (
        <Pressable style={styles.outline} onPress={() => openLink(apiLink(replay, API_URL))} accessibilityRole="button" accessibilityLabel={`Watch replay: ${s.title}`}>
          <Text style={styles.outlineText}>Watch replay</Text>
        </Pressable>
      ) : staff && s.provider !== 'microsoft_teams' ? (
        <MakeTeamsMeeting s={s} />
      ) : (
        <Text style={styles.muted}>Opens 15 min before</Text>
      )}
    </View>
  );
}

/**
 * Teach live: the teaching tools that sat on the Classes page, which is now the design everyone sees. Planning and
 * publishing a lesson, live sessions now (with the Teams meeting button), what's coming up, planned lessons,
 * replays and live attendance, on the real API.
 */
export function TeachLive() {
  const titleType = usePageTitle();
  const { wide } = useShell();
  const me = useMe();
  const staff = me.data ? isStaff(me.data.memberships) : false;
  const sessions = useLiveSessions();
  const lessons = useLessons();
  const bookings = useRescueBookings();
  const now = useMemo(() => new Date(), []);
  const g = useMemo(() => groupSessions(sessions.data ?? [], now), [sessions.data, now]);
  const planned = useMemo(() => upcomingLessons(lessons.data ?? [], now).filter((l) => l.access_mode !== 'draft'), [lessons.data, now]);
  const pending = sessions.isPending || lessons.isPending;
  const error = sessions.error ?? lessons.error;
  const replays = g.past.filter((s) => s.replay_url);
  const tutoring = teachingFrom(bookings.data ?? [], me.data?.id ?? 0, now);
  const nothing = !pending && !error && !bookings.isPending && tutoring.requests.length + tutoring.sessions.length + g.live.length + g.upcoming.length + planned.length + replays.length === 0;

  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.bg} contentContainerStyle={[styles.page, wide && styles.pageWide]} role="main" nativeID={MAIN_ID}>
      <View style={styles.hero}>
        <Text style={[styles.h1, titleType]} {...PAGE_TITLE}>
          Teach live
        </Text>
        <Text style={styles.body}>Plan lessons, open your live classes and their Teams meetings, and see who attended.</Text>
      </View>
      {pending ? <ActivityIndicator color={BLUE} accessibilityLabel="Loading your classes" /> : null}
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
      <TeachTutoring />
      {staff ? <TeachPanel /> : null}
      {staff ? <LiveClassAttendance /> : null}
      {nothing ? (
        <View style={[styles.panel, styles.empty]}>
          <Text style={styles.rowTitle}>Nothing scheduled yet</Text>
          <Text style={styles.body}>When your teachers plan lessons or live classes, they appear here.</Text>
        </View>
      ) : null}
      {g.live.length > 0 ? (
        <Section title="Live Now">
          <View style={[styles.liveGrid, wide && styles.liveGridWide]}>
            {g.live.map((s) => (
              <LiveNow key={s.id} s={s} />
            ))}
          </View>
        </Section>
      ) : null}
      {g.upcoming.length > 0 ? (
        <Section title="Coming Up">
          <View style={styles.panel}>
            {g.upcoming.map((s) => (
              <SessionRow key={s.id} s={s} staff={staff} />
            ))}
          </View>
        </Section>
      ) : null}
      {planned.length > 0 ? (
        <Section title="Planned Lessons">
          <View style={styles.panel}>
            {planned.map((l) => (
              <View key={l.id} style={styles.rowItem}>
                <View style={styles.iconBox}>
                  <Icon name="book" size={18} color={BLUE} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>{l.title}</Text>
                  <Text style={styles.muted}>{[lessonWhen(l.scheduled_at), l.class_title, l.topic_name].filter(Boolean).join(' · ')}</Text>
                </View>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
      {replays.length > 0 ? (
        <Section title="Replays">
          <View style={styles.panel}>
            {replays.map((s) => (
              <SessionRow key={s.id} s={s} replay={s.replay_url ?? undefined} />
            ))}
          </View>
        </Section>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bg: { flex: 1, backgroundColor: Maple.canvas },
  page: { gap: 22, padding: 16, paddingBottom: 110 },
  pageWide: { width: '100%', maxWidth: 1160, alignSelf: 'center', padding: 24 },
  hero: { gap: 8, padding: 22, borderRadius: 14, backgroundColor: Maple.blueSelected },
  h1: { fontSize: 28, fontWeight: '800', color: INK, letterSpacing: -0.6 },
  h2: { fontSize: 18, fontWeight: '800', color: INK },
  body: { fontSize: 14, lineHeight: 21, color: BODY },
  muted: { fontSize: 12, color: BODY },
  error: { fontSize: 13, color: Maple.errorText },
  section: { gap: 12 },
  panel: { gap: 4, padding: 6, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: Maple.surface },
  empty: { gap: 6, padding: 16 },
  liveGrid: { gap: 12 },
  liveGridWide: { flexDirection: 'row', flexWrap: 'wrap' },
  liveCard: { minWidth: 280, flexGrow: 1, flexBasis: 300, gap: 8, padding: 16, borderRadius: 12, backgroundColor: Maple.blueHover },
  liveTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  liveBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, overflow: 'hidden', fontSize: 11, fontWeight: '800', color: Maple.surface, backgroundColor: RED },
  liveTitle: { fontSize: 18, fontWeight: '800', color: Maple.surface },
  liveMeta: { fontSize: 12.5, color: Maple.blueSelected },
  join: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 8, backgroundColor: Maple.surface },
  joinText: { fontSize: 14, fontWeight: '700', color: BLUE },
  rowItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
  iconBox: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: Maple.blueSelected },
  rowTitle: { fontSize: 14, fontWeight: '700', color: INK },
  outline: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 7, borderWidth: 1, borderColor: Maple.blueLine },
  outlineText: { fontSize: 12.5, fontWeight: '700', color: BLUE },
});
