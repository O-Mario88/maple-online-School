/**
 * Maple Command's curriculum at a glance on its home (/), from the API: the national programme's levels and
 * classes, Maple-wide library items waiting for academic review, and content tasks still open
 * (docs/curriculum-cbc.md 7a–7b). Each row opens the page that does the work. Nothing is counted until it has loaded.
 */
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { Badge, Card, ErrorText, Loading, Row } from '@/components/ui';
import { useContentTasks } from '@/lib/curriculum/content-queries';
import { useProgramme } from '@/lib/curriculum/queries';
import { useReviewQueue } from '@/lib/library/queries';

const OPEN_STAGES = new Set(['assigned', 'in_review', 'changes_requested']);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function CommandCurriculumCard() {
  const programme = useProgramme('UG');
  const reviews = useReviewQueue(true);
  const tasks = useContentTasks(null, true);
  const queries = [programme, reviews, tasks];
  const failed = queries.find((q) => q.isError)?.error;

  const card = (body: ReactNode) => (
    <Card title="Curriculum" subtitle="Coverage, academic review and content development across Maple" icon="map">
      {body}
    </Card>
  );
  if (failed) return card(<ErrorText message={failed.message} />);
  if (queries.some((q) => q.isPending)) return card(<Loading label="Loading the curriculum's work" />);

  const levels = programme.data?.tracks.flatMap((t) => t.levels) ?? [];
  const classes = levels.reduce((sum, l) => sum + l.classes.length, 0);
  const waiting = (reviews.data?.items ?? []).filter((item) => item.visibility_scope === 'global').length;
  const open = (tasks.data ?? []).filter((t) => OPEN_STAGES.has(t.stage)).length;

  return card(
    <>
      <Row
        icon="check"
        title="Coverage and alignment"
        detail={`${plural(levels.length, 'level')} · ${plural(classes, 'class', 'classes')} · resources and outcomes covered`}
        onPress={() => router.push('/command/alignment')}
      />
      <Row
        icon="library"
        title="Library review"
        detail={waiting > 0 ? `${plural(waiting, 'Maple-wide item')} waiting for academic review` : 'No Maple-wide items waiting for academic review'}
        badge={<Badge label={waiting > 0 ? `${waiting} waiting` : 'Clear'} tone={waiting > 0 ? 'warning' : 'good'} />}
        onPress={() => router.push('/library-review')}
      />
      <Row
        icon="edit"
        title="Content development"
        detail={open > 0 ? `${plural(open, 'content task')} assigned or in review` : 'No content tasks open; assign them from coverage gaps'}
        badge={<Badge label={`${open} open`} tone={open > 0 ? 'info' : 'neutral'} />}
        onPress={() => router.push('/command/alignment')}
      />
      <Row icon="book" title="Curriculum and sources" detail="The national curricula and the documents they come from" onPress={() => router.push('/curriculum')} />
    </>,
  );
}
