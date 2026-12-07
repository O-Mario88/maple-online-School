/**
 * Curriculum review's Coverage view (docs/curriculum-cbc.md, 7a): for a class of the level, each subject's topics and
 * how many of its learning outcomes Maple teaches, practises and assesses; a subject opens as its coverage matrix.
 * Only Maple-wide resources that are published and reviewed count, and outcomes are counted, never resources.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Banner, Body, Card, Chip, ChipRow, EmptyState, Loading, Row } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { levelClasses, subjectBadge, subjectLine } from '@/lib/curriculum/coverage';
import type { Programme } from '@/lib/curriculum/programme';

import { CoverageCentre } from './CoverageCentre';
import { useClassCoverage } from './coverage-api';
import { CoverageMatrix } from './CoverageMatrix';

interface CoverageViewProps {
  programme: Programme | undefined;
  level: number;
  /** A class first shown, as when the Coverage Centre opens a class of another level. */
  initialClass?: number | null;
  /** Shows another level's class, from the Coverage Centre. */
  onLevelClass: (level: number, classId: number) => void;
  /** Opens the content development queue. */
  onDevelop: () => void;
}

export function CoverageView({ programme, level, initialClass = null, onLevelClass, onDevelop }: CoverageViewProps) {
  const classes = levelClasses(programme, level);
  const [chosen, setChosen] = useState<number | null>(initialClass);
  const classId = chosen !== null && classes.some((c) => c.id === chosen) ? chosen : (classes[0]?.id ?? null);
  const [subject, setSubject] = useState<number | null>(null);
  const coverage = useClassCoverage(classId);

  if (classes.length === 0) {
    return <EmptyState icon="map" title="No classes in this level" body="A level needs its classes before its coverage can be shown." />;
  }
  if (classId !== null && subject !== null) {
    return <CoverageMatrix classId={classId} subjectId={subject} onBack={() => setSubject(null)} />;
  }
  const data = coverage.data?.class.id === classId ? coverage.data : undefined;
  return (
    <View style={styles.stack}>
      <CoverageCentre onClass={(c) => (c.level_id === level ? setChosen(c.id) : onLevelClass(c.level_id, c.id))} onDevelop={onDevelop} />
      <ChipRow>
        {classes.map((c) => (
          <Chip key={c.id} label={c.name} selected={c.id === classId} onPress={() => setChosen(c.id)} />
        ))}
      </ChipRow>
      {coverage.isError ? <Banner tone="danger" title="Could not load the coverage" body={coverage.error.message} /> : null}
      {!data && coverage.isFetching ? <Loading label="Working out the coverage" /> : null}
      {data ? (
        <>
          <Body muted>
            {data.class.name} is covered against {data.curriculum.short_name}. Only Maple-wide resources that are published, not archived and
            reviewed count, each once per topic; a subject is judged by its learning outcomes, never by how many resources it has.
          </Body>
          <Card title={`${data.class.name} subjects`} subtitle="Open a subject for its matrix of topics by kind of resource" icon="chart">
            {data.subjects.length === 0 ? <EmptyState icon="search" title="No subjects" body="This class takes no subjects in the curriculum yet." /> : null}
            {data.subjects.map((s) => {
              const badge = subjectBadge(s);
              return (
                <Row
                  key={s.id}
                  icon="book"
                  title={s.name}
                  detail={subjectLine(s)}
                  badge={<Badge label={badge.label} tone={badge.tone} />}
                  onPress={() => setSubject(s.id)}
                  accessibilityHint="Opens the subject's coverage matrix"
                />
              );
            })}
          </Card>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
});
