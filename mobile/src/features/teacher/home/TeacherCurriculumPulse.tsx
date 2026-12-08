/**
 * Live Uganda NCDC Curriculum Pulse card rendered on LiveTeacherHome (/):
 * surfaces active Schemes of Work, waiting Activities of Integration, waiting Project Work
 * teams, and Exercise outcome gaps from the live Go API.
 */
import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, Tap, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { useWaitingActivityWork } from '@/features/teacher/activities/activities-api';
import { useStaffExercises } from '@/features/teacher/activities/exercises-api';
import { useWaitingTeams } from '@/features/teacher/activities/projects-api';
import { useSchemes } from '@/lib/curriculum/schemes-queries';

export function TeacherCurriculumPulse() {
  const schemes = useSchemes(true);
  const activities = useWaitingActivityWork();
  const teams = useWaitingTeams();
  const exercises = useStaffExercises();

  const schemeCount = schemes.data?.schemes.length ?? 0;
  const aoiWaiting = activities.data?.length ?? 0;
  const projectWaiting = teams.data?.length ?? 0;
  const exerciseGaps = (exercises.data ?? []).reduce((sum, e) => sum + e.gaps, 0);

  const tiles = [
    {
      label: 'Schemes of Work',
      value: String(schemeCount),
      icon: 'map' as const,
      tone: 'info' as const,
      href: '/curriculum' as Href,
    },
    {
      label: 'AoIs to Mark',
      value: String(aoiWaiting),
      icon: 'bulb' as const,
      tone: aoiWaiting > 0 ? ('warning' as const) : ('neutral' as const),
      href: '/teach/assignments?tab=activities' as Href,
    },
    {
      label: 'Project Reviews',
      value: String(projectWaiting),
      icon: 'target' as const,
      tone: projectWaiting > 0 ? ('warning' as const) : ('neutral' as const),
      href: '/teach/assignments?tab=projects' as Href,
    },
    {
      label: 'Exercise Gaps',
      value: String(exerciseGaps),
      icon: 'edit' as const,
      tone: exerciseGaps > 0 ? ('danger' as const) : ('good' as const),
      href: '/teach/assignments?tab=exercises' as Href,
    },
  ];

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.titleRow}>
          <Icon name="map" size={16} color={Maple.blue} />
          <View style={styles.flexOne}>
            <Type role="cardTitle">Uganda NCDC Curriculum Pulse</Type>
            <Type role="meta">
              Live Schemes of Work, Activities of Integration, Project Work and Exercise gaps.
            </Type>
          </View>
        </View>
        <View style={styles.actions}>
          <Button
            label="Curriculum & Schemes"
            icon="book"
            variant="secondary"
            compact
            onPress={() => router.push('/curriculum' as Href)}
          />
          <Button
            label="New Activity"
            icon="bulb"
            compact
            onPress={() => router.push('/teach/assignments/new?type=integration' as Href)}
          />
        </View>
      </View>

      <View style={styles.tiles}>
        {tiles.map((t) => (
          <Tap
            key={t.label}
            label={`${t.label}: ${t.value}`}
            onPress={() => router.push(t.href)}
            style={styles.tile}>
            <Icon name={t.icon} size={15} color={Maple.blue} />
            <View style={styles.flexOne}>
              <Type role="meta" lines={1}>
                {t.label}
              </Type>
            </View>
            <Badge label={t.value} tone={t.tone} />
          </Tap>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Maple.surface,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.blueSelected,
    padding: Space.md,
    gap: Space.sm,
  },
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    flex: 1,
    minWidth: 220,
  },
  flexOne: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  tile: {
    flexGrow: 1,
    minWidth: 160,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.blueSelected,
    backgroundColor: Maple.blueSoft,
  },
});
