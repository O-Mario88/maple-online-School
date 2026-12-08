import { router } from 'expo-router';
import { Linking, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, EmptyState, Loading } from '@/components/ui';
import { ClassroomTopBar } from '@/features/classroom/ClassroomTopBar';
import { Panel } from '@/features/classroom/Panels';
import { Brand } from '@/features/public/palette';
import { LightOnly } from '@/hooks/use-theme';
import { whenLabel } from '@/lib/format/dates';
import { useLiveSession, useOpenLiveRoom } from '@/lib/lessons/queries';

import { type ClassroomFacts, classroomFromSession } from './live-classroom';

const CLASSROOM_WIDE = 1100;
const SIDE = 400;

function Holding({ children }: { children: React.ReactNode }) {
  return (
    <LightOnly>
      <SafeAreaView style={styles.safe}>{children}</SafeAreaView>
    </LightOnly>
  );
}

function NoClass() {
  return (
    <Holding>
      <EmptyState
        icon="live"
        title="This class isn't live"
        body="It may have ended. Check your timetable for the next one."
        action={<Button label="Go home" variant="secondary" compact onPress={() => router.replace('/')} />}
      />
    </Holding>
  );
}

/** What the stage says, and the one thing it offers, for the class's state. */
function StageWords({ room }: { room: ClassroomFacts }) {
  const openRoom = useOpenLiveRoom();
  switch (room.state) {
    case 'join':
      return (
        <>
          <Text style={styles.stageTitle} accessibilityRole="header">
            {room.live ? 'The class is on' : 'The room is open'}
          </Text>
          <Text style={styles.stageBody}>{`It runs in its video room. Join to see and hear ${room.teacher}.`}</Text>
          <Button label="Join the class" busy={openRoom.busy} onPress={() => void openRoom.open(room.id)} />
        </>
      );
    case 'wait':
      return (
        <>
          <Text style={styles.stageTitle} accessibilityRole="header">
            {room.startsAt ? `Starts ${whenLabel(room.startsAt)}` : 'Not scheduled yet'}
          </Text>
          <Text style={styles.stageBody}>The room opens 15 minutes before the start.</Text>
        </>
      );
    case 'replay':
      return (
        <>
          <Text style={styles.stageTitle} accessibilityRole="header">
            This class has ended
          </Text>
          <Text style={styles.stageBody}>Its recording is ready to watch.</Text>
          <Button label="Watch the replay" onPress={() => void Linking.openURL(room.replay as string)} />
        </>
      );
    case 'cancelled':
      return (
        <Text style={styles.stageTitle} accessibilityRole="header">
          This class was cancelled
        </Text>
      );
    default:
      return (
        <>
          <Text style={styles.stageTitle} accessibilityRole="header">
            This class has ended
          </Text>
          <Text style={styles.stageBody}>Check your timetable for the next one.</Text>
        </>
      );
  }
}

/** The classroom's stage on a real build: the way into the video room, where the sample draws the teacher. */
function JoinStage({ room, compact }: { room: ClassroomFacts; compact: boolean }) {
  return (
    <View style={[styles.stage, compact && styles.stageCompact]}>
      <Icon name="live" size={compact ? 28 : 40} color={Brand.surface} />
      <StageWords room={room} />
    </View>
  );
}

function Room({ room }: { room: ClassroomFacts }) {
  const { width } = useWindowDimensions();
  const wide = width >= CLASSROOM_WIDE;
  const notes = room.notes ? (
    <Panel title="Lesson notes" flat>
      <Text style={styles.notes}>{room.notes}</Text>
    </Panel>
  ) : null;
  return (
    <LightOnly>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <ClassroomTopBar
          title={room.title}
          board={room.board}
          students={room.students}
          teacher={room.teacher}
          startSeconds={room.startSeconds}
          lengthSeconds={room.lengthSeconds}
          wide={wide}
          live={room.live}
        />
        <ScrollView style={styles.flex} contentContainerStyle={styles.page}>
          {wide ? (
            <View style={styles.top}>
              <View style={styles.center}>
                <JoinStage room={room} compact={false} />
              </View>
              {notes ? <View style={styles.side}>{notes}</View> : null}
            </View>
          ) : (
            <View style={styles.narrow}>
              <JoinStage room={room} compact />
              {notes ? <View style={styles.narrowBody}>{notes}</View> : null}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </LightOnly>
  );
}

/** A real build's live classroom for one live session: its facts from the API and the way into its room. */
export function LiveClassroom({ id }: { id: number | null }) {
  const session = useLiveSession(id);
  if (id === null) return <NoClass />;
  if (session.isPending) {
    return (
      <Holding>
        <Loading label="Opening the class" />
      </Holding>
    );
  }
  if (session.isError) {
    return (
      <Holding>
        <EmptyState
          icon="alert"
          title="The class didn’t load"
          body="Check your connection and try again."
          action={<Button label="Try again" variant="secondary" compact onPress={() => void session.refetch()} />}
        />
      </Holding>
    );
  }
  if (!session.data) return <NoClass />;
  return <Room room={classroomFromSession(session.data, new Date())} />;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Brand.surface },
  flex: { flex: 1 },
  page: { backgroundColor: Brand.canvas, paddingBottom: 24 },
  top: { flexDirection: 'row', alignItems: 'stretch', gap: 10, paddingHorizontal: 10 },
  center: { flex: 1, paddingVertical: 10 },
  side: { width: SIDE, marginVertical: 10, padding: 18, borderRadius: 14, backgroundColor: Brand.surface },
  stage: {
    aspectRatio: 932 / 476,
    borderRadius: 12,
    backgroundColor: Brand.video,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    padding: 24,
  },
  stageCompact: { aspectRatio: undefined, minHeight: 240, gap: 10, padding: 18 },
  stageTitle: { fontSize: 22, fontWeight: '800', color: Brand.surface, textAlign: 'center' },
  stageBody: { fontSize: 15, lineHeight: 22, color: Brand.surface, textAlign: 'center', maxWidth: 460 },
  notes: { fontSize: 14, lineHeight: 21, color: Brand.ink },
  narrow: { gap: 12, padding: 12 },
  narrowBody: { padding: 14, borderRadius: 14, backgroundColor: Brand.surface },
});
