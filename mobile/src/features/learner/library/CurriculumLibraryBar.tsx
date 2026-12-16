/**
 * Interactive Uganda NCDC curriculum filter bar for the Live Library:
 * filters library items by Education Level (P4–S6) -> Class -> Subject -> Official Topic -> Approved.
 */
import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, Chip, ChipRow, Tap, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { useTopics } from '@/features/command/alignment/alignment-api';
import type { ProgrammeClass, ProgrammeLevel } from '@/lib/curriculum/programme';
import { useProgramme } from '@/lib/curriculum/queries';
import type { LibraryItem } from '@/lib/library/library';

export interface LibraryCurriculumFilter {
  readonly levelId: number | null;
  readonly classLevelId: number | null;
  readonly subjectId: number | null;
  readonly topicId: number | null;
  readonly approvedOnly: boolean;
}

export const EMPTY_LIBRARY_FILTER: LibraryCurriculumFilter = {
  levelId: null,
  classLevelId: null,
  subjectId: null,
  topicId: null,
  approvedOnly: false,
};

export function hasActiveLibraryFilter(f: LibraryCurriculumFilter): boolean {
  return (
    f.levelId !== null ||
    f.classLevelId !== null ||
    f.subjectId !== null ||
    f.topicId !== null ||
    f.approvedOnly
  );
}

/** Filters live library items against the chosen Uganda NCDC curriculum placement. */
export function filterLibraryByCurriculum(
  items: readonly LibraryItem[],
  filter: LibraryCurriculumFilter,
  levels: readonly ProgrammeLevel[],
): LibraryItem[] {
  const allowedClassIds =
    filter.levelId !== null
      ? new Set(levels.find((l) => l.id === filter.levelId)?.classes.map((c) => c.id) ?? [])
      : null;

  return items.filter((item) => {
    if (filter.approvedOnly && !item.approved) return false;
    if (allowedClassIds && (!item.class_level || !allowedClassIds.has(item.class_level))) return false;
    if (filter.classLevelId !== null && item.class_level !== filter.classLevelId) return false;
    if (filter.subjectId !== null && item.subject !== filter.subjectId) return false;
    if (filter.topicId !== null && item.topic !== filter.topicId) return false;
    return true;
  });
}

interface Props {
  filter: LibraryCurriculumFilter;
  onChange: (next: LibraryCurriculumFilter) => void;
  totalCount: number;
  shownCount: number;
  country?: string;
}

export function CurriculumLibraryBar({
  filter,
  onChange,
  totalCount,
  shownCount,
  country = 'UG',
}: Props) {
  const programme = useProgramme(country);
  const levels = programme.data?.tracks.flatMap((t) => t.levels) ?? [];
  const activeLevel: ProgrammeLevel | undefined = levels.find((l) => l.id === filter.levelId);
  const activeClass: ProgrammeClass | undefined = activeLevel?.classes.find(
    (c) => c.id === filter.classLevelId,
  );
  const topics = useTopics(filter.classLevelId, filter.subjectId);
  const active = hasActiveLibraryFilter(filter);

  const levelBadge = (l: ProgrammeLevel) =>
    l.name.toLowerCase().includes('primary') ? `${l.name} · Maple CBC` : l.name;

  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <View style={styles.headTitle}>
          <Icon name="map" size={16} color={Maple.blue} />
          <View style={styles.flexOne}>
            <Type role="cardTitle">Browse by Uganda Curriculum (P4–S6)</Type>
            <Type role="meta">
              Filter notes, textbooks, past papers and videos by class level, subject and official topic.
            </Type>
          </View>
        </View>
        <View style={styles.headActions}>
          <Badge
            label={active ? `${shownCount} of ${totalCount}` : `${totalCount} resources`}
            tone={active ? 'info' : 'neutral'}
          />
          <Button
            label="Curriculum"
            icon="book"
            variant="secondary"
            compact
            onPress={() => router.push('/curriculum' as Href)}
          />
        </View>
      </View>

      {levels.length > 0 ? (
        <View style={styles.filterGroup}>
          <Type role="meta">Education Level</Type>
          <ChipRow>
            <Chip
              label="All levels"
              selected={filter.levelId === null}
              onPress={() =>
                onChange({
                  ...filter,
                  levelId: null,
                  classLevelId: null,
                  subjectId: null,
                  topicId: null,
                })
              }
            />
            {levels.map((l) => (
              <Chip
                key={l.id}
                label={levelBadge(l)}
                selected={filter.levelId === l.id}
                onPress={() =>
                  onChange({
                    ...filter,
                    levelId: l.id,
                    classLevelId: null,
                    subjectId: null,
                    topicId: null,
                  })
                }
              />
            ))}
            <Chip
              label="Academically Approved"
              selected={filter.approvedOnly}
              onPress={() => onChange({ ...filter, approvedOnly: !filter.approvedOnly })}
            />
          </ChipRow>
        </View>
      ) : null}

      {activeLevel ? (
        <View style={styles.filterGroup}>
          <Type role="meta">Class</Type>
          <ChipRow>
            <Chip
              label={`All ${activeLevel.name}`}
              selected={filter.classLevelId === null}
              onPress={() =>
                onChange({ ...filter, classLevelId: null, subjectId: null, topicId: null })
              }
            />
            {activeLevel.classes.map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                selected={filter.classLevelId === c.id}
                onPress={() =>
                  onChange({ ...filter, classLevelId: c.id, subjectId: null, topicId: null })
                }
              />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {activeClass ? (
        <View style={styles.filterGroup}>
          <Type role="meta">Subject ({activeClass.name})</Type>
          <ChipRow>
            <Chip
              label="All subjects"
              selected={filter.subjectId === null}
              onPress={() => onChange({ ...filter, subjectId: null, topicId: null })}
            />
            {activeClass.subjects.map((s) => (
              <Chip
                key={s.id}
                label={s.name}
                selected={filter.subjectId === s.id}
                onPress={() => onChange({ ...filter, subjectId: s.id, topicId: null })}
              />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {filter.classLevelId !== null && filter.subjectId !== null && (topics.data?.length ?? 0) > 0 ? (
        <View style={styles.filterGroup}>
          <Type role="meta">Official Topic</Type>
          <ChipRow>
            <Chip
              label="All topics"
              selected={filter.topicId === null}
              onPress={() => onChange({ ...filter, topicId: null })}
            />
            {(topics.data ?? []).map((t) => (
              <Chip
                key={t.id}
                label={t.name}
                selected={filter.topicId === t.id}
                onPress={() => onChange({ ...filter, topicId: t.id })}
              />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {active ? (
        <View style={styles.clearRow}>
          <Tap
            label="Clear curriculum filters"
            onPress={() => onChange(EMPTY_LIBRARY_FILTER)}
            style={styles.clearBtn}>
            <Icon name="close" size={12} color={Maple.blue} />
            <Type role="meta">Clear curriculum filters</Type>
          </Tap>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Maple.surface,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.blueSelected,
    padding: Space.md,
    gap: Space.sm,
  },
  headRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  headTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    flex: 1,
    minWidth: 220,
  },
  headActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
  },
  flexOne: { flex: 1 },
  filterGroup: { gap: Space.xxs },
  clearRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.xs,
  },
});
