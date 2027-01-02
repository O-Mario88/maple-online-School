/**
 * Maple Command › Curriculum review (/command/alignment): how every catalogue resource and past paper in a
 * level stands against its curriculum version (docs/curriculum-cbc.md, phase 3), and, in the Coverage view, what
 * those reviews add up to for each class, subject, topic and learning outcome (7a). Platform admins only; the
 * API refuses everyone else. Nothing is marked aligned, CBC or official until a reviewer says so here.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Banner, Body, Button, Card, Chip, ChipRow, EmptyState, Grid, Loading, Row, Segmented, Stat, useShell } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { CmdHead, type CmdMe, CommandDesk, CommandPhone } from '@/features/command/kit/CommandFrame';
import { PageHead } from '@/features/school/kit/AdminKit';
import { useMe } from '@/lib/auth/auth-context';
import { STATUS_LABELS, STATUSES, reviewLevels, statusTone, summaryDetail, type AlignmentLevelPage, type AlignmentStatus } from '@/lib/curriculum/alignment';
import { useProgramme } from '@/lib/curriculum/queries';
import { useUnreadCount } from '@/lib/inbox/queries';

import { useAlignmentLevel, type ResourceRef } from './alignment-api';
import { CoverageView } from './CoverageView';
import { DevelopmentView } from './DevelopmentView';
import { ExerciseSheet } from './ExerciseSheet';
import { ReviewSheet } from './ReviewSheet';

const COUNTRY = 'UG';
const ALIGNMENT_SEARCH = 'Search curricula, subjects, learning outcomes, or past papers...';
const ALIGNMENT_SUBTITLE =
  "How each resource, exercise and past paper lines up with its level's curriculum, and what Maple covers for every topic and outcome. Nothing counts as aligned, CBC or official until a reviewer marks it here.";
const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

type ReviewView = 'resources' | 'coverage' | 'development';

export function AlignmentScreen() {
  const programme = useProgramme(COUNTRY);
  const levels = reviewLevels(programme.data);
  const [chosen, setChosen] = useState<number | null>(null);
  const level = chosen ?? levels[0]?.id ?? null;
  const [status, setStatus] = useState<AlignmentStatus | null>(null);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<ResourceRef | null>(null);
  const [exercise, setExercise] = useState<number | null>(null);
  const [view, setView] = useState<ReviewView>('resources');
  const [coverageClass, setCoverageClass] = useState<number | null>(null);
  const list = useAlignmentLevel(level, status, page);
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const person: CmdMe = {
    name: me.data?.full_name ?? '',
    role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff',
    notifications: unread.data ?? 0,
  };

  const pick = (next: { level?: number; status?: AlignmentStatus | null }) => {
    if (next.level !== undefined) {
      setChosen(next.level);
      setCoverageClass(null);
    }
    if (next.status !== undefined) setStatus(next.status);
    setPage(1);
  };

  const content = (
    <View style={styles.stack}>
      {programme.isPending ? <Loading label="Loading the curriculum" /> : null}
      {programme.isError ? <Banner tone="danger" title="Could not load the curriculum" body={programme.error.message} /> : null}
      {programme.data && levels.length === 0 ? (
        <EmptyState icon="map" title="No curriculum version to review against" body="A level needs an approved curriculum version before its resources can be reviewed." />
      ) : null}
      {levels.length > 1 ? (
        <Segmented
          label="Level"
          options={levels.map((l) => ({ value: String(l.id), label: l.name }))}
          value={String(level)}
          onChange={(v) => pick({ level: Number(v) })}
        />
      ) : null}
      {levels.length > 0 ? (
        <Segmented
          label="View"
          options={[
            { value: 'resources' as const, label: 'Resources' },
            { value: 'coverage' as const, label: 'Coverage' },
            { value: 'development' as const, label: 'Development' },
          ]}
          value={view}
          onChange={setView}
        />
      ) : null}
      {view === 'coverage' && level !== null ? (
        <CoverageView
          key={level}
          programme={programme.data}
          level={level}
          initialClass={coverageClass}
          onLevelClass={(next, classId) => {
            if (!levels.some((l) => l.id === next)) return;
            setChosen(next);
            setCoverageClass(classId);
          }}
          onDevelop={() => setView('development')}
        />
      ) : null}
      {view === 'development' && level !== null ? <DevelopmentView key={level} programme={programme.data} level={level} /> : null}
      {view === 'resources' && list.isError ? <Banner tone="danger" title="Could not load the review" body={list.error.message} /> : null}
      {view !== 'resources' ? null : list.data ? (
        <View style={styles.stack}>
          <Body muted>
            {list.data.level.name} is reviewed against {list.data.level.curriculum.short_name}.
          </Body>
          {/* The tiles on wide screens; on phones the counts sit in the filter chips, so the list stays in view. */}
          {wide ? (
            <Grid min={150}>
              {STATUSES.map((s) => (
                <Stat key={s} label={STATUS_LABELS[s]} value={String(list.data.counts[s] ?? 0)} tone={statusTone(s)} />
              ))}
            </Grid>
          ) : null}
          <ChipRow>
            <Chip label="All" selected={status === null} onPress={() => pick({ status: null })} />
            {STATUSES.map((s) => (
              <Chip key={s} label={`${STATUS_LABELS[s]} · ${list.data.counts[s] ?? 0}`} selected={status === s} onPress={() => pick({ status: s })} />
            ))}
          </ChipRow>
          <ResourceList page={list.data} onOpen={setOpen} onExercise={setExercise} onPage={setPage} />
        </View>
      ) : level !== null && list.isPending ? (
        <Loading label="Loading the review" />
      ) : null}
      {open ? <ReviewSheet target={open} onClose={() => setOpen(null)} /> : null}
      {exercise !== null ? <ExerciseSheet id={exercise} onClose={() => setExercise(null)} /> : null}
    </View>
  );

  if (wide) {
    return (
      <CommandDesk me={person} search={ALIGNMENT_SEARCH} active="Learning & Academic">
        <CmdHead title="Curriculum review" subtitle={ALIGNMENT_SUBTITLE} />
        {content}
      </CommandDesk>
    );
  }
  return (
    <CommandPhone me={person}>
      <PageHead phone title="Curriculum review" subtitle={ALIGNMENT_SUBTITLE} />
      {content}
    </CommandPhone>
  );
}

interface ResourceListProps {
  page: AlignmentLevelPage;
  onOpen: (ref: ResourceRef) => void;
  onExercise: (id: number) => void;
  onPage: (page: number) => void;
}

function ResourceList({ page, onOpen, onExercise, onPage }: ResourceListProps) {
  const pages = Math.max(1, Math.ceil(page.total / page.page_size));
  const shown = page.total === 1 ? '1 resource' : `${page.total} resources`;
  return (
    <Card title={shown} subtitle={pages > 1 ? `Page ${page.page} of ${pages}` : undefined} icon="book">
      {page.resources.length === 0 ? <EmptyState icon="search" title="Nothing here" body="No resource in this level has this status." /> : null}
      {page.resources.map((r) => (
        <Row
          key={`${r.kind}:${r.id}`}
          icon={r.kind === 'papers' ? 'doc' : r.kind === 'exercises' ? 'clipboard' : 'book'}
          title={r.title}
          detail={summaryDetail(r)}
          badge={<Badge label={STATUS_LABELS[r.status]} tone={statusTone(r.status)} />}
          onPress={() => (r.kind === 'exercises' ? onExercise(Number(r.id)) : onOpen({ kind: r.kind, id: r.id }))}
          accessibilityHint="Opens its review"
        />
      ))}
      {pages > 1 ? (
        <View style={styles.pager}>
          <Button label="Previous" variant="secondary" compact disabled={page.page <= 1} onPress={() => onPage(page.page - 1)} />
          <Button label="Next" variant="secondary" compact disabled={page.page >= pages} onPress={() => onPage(page.page + 1)} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  pager: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two, paddingTop: Spacing.three },
});
