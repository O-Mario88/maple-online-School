/**
 * One subject of a class as a coverage matrix (§56–57): each topic's kinds of resource with their status, and the
 * topic's learning outcomes with what teaches, practises and assesses them. A kind opens in a sheet that explains its
 * status and can mark it not applicable.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Banner, Body, Button, Card, Grid, Loading, Row, Stat, Tap, useShell } from '@/components/ui';
import { Type } from '@/components/ui/Type';
import { Radius, Spacing, type Theme } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import {
  cellDetail,
  coverageTone,
  KIND_LABELS,
  outcomeBadge,
  outcomeLine,
  STATUS_LABELS,
  topicLine,
  type CoverageCell,
  type SubjectCoverage,
  type TopicCoverage,
} from '@/lib/curriculum/coverage';
import { choiceLine, SCHOOL_CHOICE_LABEL } from '@/lib/curriculum/topic-choice';
import { constructsLine } from '@/lib/curriculum/topic-constructs';

import { useSubjectCoverage } from './coverage-api';
import { CoverageCellSheet } from './CoverageCellSheet';

interface CoverageMatrixProps {
  classId: number;
  subjectId: number;
  onBack: () => void;
}

export function CoverageMatrix({ classId, subjectId, onBack }: CoverageMatrixProps) {
  const matrix = useSubjectCoverage(classId, subjectId);
  const [open, setOpen] = useState<{ topic: number; kind: CoverageCell['kind'] } | null>(null);
  const data = matrix.data;
  const topic = data?.topics.find((t) => t.id === open?.topic);
  const cell = topic?.cells.find((c) => c.kind === open?.kind);
  return (
    <View style={styles.stack}>
      <View style={styles.back}>
        <Button label="All Subjects" icon="chevronLeft" variant="tertiary" compact onPress={onBack} />
      </View>
      {matrix.isPending ? <Loading label="Working out the matrix" /> : null}
      {matrix.isError ? <Banner tone="danger" title="Could not load the matrix" body={matrix.error.message} /> : null}
      {data ? <MatrixBody data={data} onOpen={(t, c) => setOpen({ topic: t.id, kind: c.kind })} /> : null}
      {data && topic && cell ? <CoverageCellSheet matrix={data} topic={topic} cell={cell} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}

function MatrixBody({ data, onOpen }: { data: SubjectCoverage; onOpen: (t: TopicCoverage, c: CoverageCell) => void }) {
  const { wide } = useShell();
  const outcomes = data.topics.flatMap((t) => t.outcomes);
  const taught = outcomes.filter((o) => o.resources > 0).length;
  const practised = outcomes.filter((o) => o.practice > 0).length;
  const assessed = outcomes.filter((o) => o.assessments > 0).length;
  const missing = data.topics.reduce((n, t) => n + t.cells.filter((c) => c.status === 'missing').length, 0);
  return (
    <>
      <Type role="sectionTitle">{`${data.subject.name} · ${data.class.name}`}</Type>
      <Body muted>Covered against {data.curriculum.short_name}. Each topic shows every kind of resource; open one to see what it means or to mark it not applicable.</Body>
      {wide && outcomes.length > 0 ? (
        <Grid min={150}>
          <Stat label="Outcomes taught" value={`${taught} of ${outcomes.length}`} tone={taught === outcomes.length ? 'good' : 'neutral'} />
          <Stat label="Outcomes practised" value={`${practised} of ${outcomes.length}`} tone="info" />
          <Stat label="Outcomes assessed" value={`${assessed} of ${outcomes.length}`} tone="accent" />
          <Stat label="Kinds missing" value={String(missing)} tone={missing > 0 ? 'danger' : 'good'} />
        </Grid>
      ) : null}
      {data.topics.length === 0 ? (
        <Body muted>No topics are recorded for this subject in this class yet; they come with the verified syllabus.</Body>
      ) : null}
      {data.topics.map((t) => (
        <TopicCard key={t.id} topic={t} onOpen={(c) => onOpen(t, c)} />
      ))}
    </>
  );
}

function TopicCard({ topic, onOpen }: { topic: TopicCoverage; onOpen: (c: CoverageCell) => void }) {
  return (
    <Card title={topic.name} subtitle={topicLine(topic)} icon="map">
      {topic.choice ? <Row icon="layers" title={SCHOOL_CHOICE_LABEL} detail={`${choiceLine(topic.choice)} Maple covers every option.`} /> : null}
      {topic.constructs ? <Row icon="target" title="End-of-cycle assessment" detail={constructsLine(topic.constructs)} /> : null}
      <Grid min={150}>
        {topic.cells.map((c) => (
          <CellTile key={c.kind} cell={c} topic={topic.name} onPress={() => onOpen(c)} />
        ))}
      </Grid>
      <View style={styles.outcomes}>
        <Type role="label">Learning outcomes</Type>
        {topic.outcomes.length === 0 ? <Body muted>No learning outcomes recorded for this topic yet; they come with the verified syllabus.</Body> : null}
        {topic.outcomes.map((o) => {
          const badge = outcomeBadge(o);
          return (
            <Row
              key={o.id}
              icon="flag"
              title={o.code ? `${o.code} ${o.description}` : o.description}
              detail={outcomeLine(o)}
              badge={<Badge label={badge.label} tone={badge.tone} />}
            />
          );
        })}
      </View>
    </Card>
  );
}

function CellTile({ cell, topic, onPress }: { cell: CoverageCell; topic: string; onPress: () => void }) {
  const { styles: s } = useStyles(makeStyles);
  const detail = cellDetail(cell);
  return (
    <Tap
      onPress={onPress}
      label={`${KIND_LABELS[cell.kind]} ${STATUS_LABELS[cell.status]}${detail ? ` ${detail}` : ''}, ${topic}`}
      hint="Explains the status and can mark it not applicable"
      style={s.tile}
      hoverStyle={s.tileHover}>
      <Type role="label" lines={2}>
        {KIND_LABELS[cell.kind]}
      </Type>
      <Badge label={STATUS_LABELS[cell.status]} tone={coverageTone(cell.status)} />
      {detail ? <Type role="meta">{detail}</Type> : null}
    </Tap>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    tile: {
      flexGrow: 1,
      gap: Spacing.two,
      alignItems: 'flex-start',
      minHeight: 96,
      padding: Spacing.three,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: Radius.md,
      backgroundColor: t.backgroundElement,
    },
    tileHover: { borderColor: t.borderStrong },
  });
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  back: { alignItems: 'flex-start' },
  outcomes: { gap: Spacing.two, paddingTop: Spacing.three },
});
