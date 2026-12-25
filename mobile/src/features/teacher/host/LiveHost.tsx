/**
 * Teach › Host in real builds: the approved design (HostDesk, HostPhone) drawn on a real live session from the Go API.
 * Opens the session named in the route, else the one running now, the next, or the latest taught.
 */
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { PageScroll } from '@/components/shell/PageScroll';
import { EmptyState, Loading, Screen, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { RefScale } from '@/features/public/home/RefScale';
import { API_URL } from '@/lib/api/client';
import { recordRoomOpened } from '@/lib/lessons/room';
import { DESIGN_DATA } from '@/lib/mock';

import { useClassQuiz } from './ClassQuiz';
import { hostFromApi, pickHostSession } from './host-data';
import { openLink, shareLink, useEndClass, useHostConsole, useHostSessions } from './host-api';
import type { HostLive } from './host-frame';
import { HOST_REF_WIDTH, HostDesk, HostPhone } from './HostViews';

export function LiveHost() {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const named = sessionId && /^\d+$/.test(sessionId) ? Number(sessionId) : null;
  const sessions = useHostSessions(named === null);
  const id = named ?? (sessions.data ? pickHostSession(sessions.data, new Date()) : null);
  const host = useHostConsole(id);
  const endClass = useEndClass(id);
  // Awaits Edwin's approval, so builds without the design's data keep the card as it is.
  const quiz = useClassQuiz(DESIGN_DATA ? id : null);
  const { wide } = useShell();
  const { width } = useWindowDimensions();

  const page = useMemo(() => (host.data ? hostFromApi(host.data, new Date(), API_URL) : null), [host.data]);
  const link = host.data?.session.meeting_link;
  const live: HostLive = useMemo(
    () => ({
      invite: () => void shareLink(link),
      openRoom: () => {
        if (link) recordRoomOpened(id);
        void openLink(link);
      },
      present: (m) => void openLink(m.url),
      quiz,
      endClass,
    }),
    [link, id, quiz, endClass],
  );

  if (sessions.isPending && named === null) return <Loading label="Loading your live sessions" />;
  if (id === null) {
    return (
      <Screen title="Live Host Console">
        <EmptyState icon="live" title="No live sessions scheduled" body="Schedule a session in your Teaching Calendar to host it here." />
      </Screen>
    );
  }
  if (host.isPending) return <Loading label="Opening the host console" />;
  if (!page) {
    return (
      <Screen title="Live Host Console">
        <EmptyState icon="live" title="This session isn't yours to host" body="Only the class's teacher or the school's leaders can open its host console." />
      </Screen>
    );
  }
  if (!wide) return <HostPhone key={page.sessionId} h={page} live={live} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={HOST_REF_WIDTH}>
        <HostDesk key={page.sessionId} h={page} live={live} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: Maple.blueSelected },
});
