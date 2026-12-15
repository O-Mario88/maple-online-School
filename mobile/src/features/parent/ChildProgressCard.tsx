/**
 * Each approved child's progress on a parent's Academics page (docs/curriculum-cbc.md, 7d; specification §53): their
 * subjects with the four measures kept apart, what is still to hand in, where each Activity of Integration, project and
 * practical stands, their teachers' latest feedback and where support will help, all in plain words. It is the child's
 * own progress as they read it, without their reflections, answers or portfolio, and never compares them with anyone.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Card, ErrorText, Loading, Row, Type } from '@/components/ui';
import { Space } from '@/constants/maple';
import { toDoLine, type Measures } from '@/lib/curriculum/progress';
import { PARENT_NOTE, parentMeasureLines, subjectLine, supportReason, workBadge, workLine, type ChildReport } from '@/lib/curriculum/reports';
import { useParentProgress } from '@/lib/curriculum/reports-queries';

/** Read only for each measure's meaning, said once above the subjects. */
const ZERO_MEASURES: Measures = {
  coverage: { done: 0, of: 0 },
  activities: { done: 0, of: 0 },
  practice: { of: 0, tried: 0, secure: 0, developing: 0, gap: 0 },
  outcomes: { of: 0, demonstrating: 0, developing: 0, further_practice: 0 },
};

/** Every approved child's report; nothing when the parent has none linked. */
export function ChildProgressCard({ enabled }: { enabled: boolean }) {
  const report = useParentProgress(enabled);
  if (!enabled) return null;
  if (report.isPending) return <Loading label="Loading your children’s progress" />;
  if (report.isError) {
    return (
      <Card title="Learning progress" icon="chart">
        <ErrorText message={report.error.message} />
      </Card>
    );
  }
  return (
    <>
      {report.data.children.map((c) => (
        <ChildPart key={c.learner.id} child={c} />
      ))}
    </>
  );
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

const WORK_ICONS = { project: 'target', practical: 'flask' } as const;

function ChildPart({ child }: { child: ChildReport }) {
  const name = firstName(child.learner.name);
  const where = [child.context.levels.map((l) => l.name).join(', '), child.curriculum].filter(Boolean).join(' · ');
  // A learner in more than one level can take a subject of the same name in each: say which.
  const manyLevels = child.context.levels.length > 1;
  return (
    <Card title={`${child.learner.name}: learning progress`} subtitle={PARENT_NOTE} icon="chart">
      {where ? <Type role="meta">{where}</Type> : null}
      <Part title="Subjects">
        {child.subjects.length === 0 ? <Body muted>{`${name} has no subjects set up yet.`}</Body> : null}
        {child.subjects.length > 0 ? (
          <Type role="meta" tone="muted">
            {`${parentMeasureLines(ZERO_MEASURES, name)
              .map((m) => `${m.title}: ${m.about}`)
              .join('. ')}.`}
          </Type>
        ) : null}
        {child.subjects.map((s) => (
          <Row
            key={s.subject.key}
            icon="book"
            title={manyLevels ? `${s.subject.name} · ${s.subject.level.name}` : s.subject.name}
            detail={subjectLine(s, name)}
          />
        ))}
      </Part>
      <Part title="Where support will help">
        {child.support.length === 0 ? <Body muted>{`No teacher has asked ${name} for more practice on anything yet.`}</Body> : null}
        {child.support.map((r) => (
          <Row
            key={`${r.subject_key}-${r.outcome.id}`}
            icon="target"
            title={r.outcome.description}
            detail={[r.subject_name, r.topic_name, supportReason(r.reason)].filter(Boolean).join(' · ')}
          />
        ))}
      </Part>
      <Part title="Still to hand in">
        {child.to_do.length === 0 ? <Body muted>Nothing waiting to be handed in.</Body> : null}
        {child.to_do.map((t) => (
          <Row key={`${t.kind}-${t.activity_id}`} icon="clipboard" title={t.title} detail={`${t.subject_name} · ${toDoLine(t)}`} />
        ))}
      </Part>
      <Part title="Activities of Integration, projects and practicals handed in">
        {child.work.length === 0 ? <Body muted>{`${name} has not handed any in yet.`}</Body> : null}
        {child.work.map((w) => {
          const badge = workBadge(w.state);
          return (
            <Row
              key={`${w.kind}-${w.activity_id}`}
              icon={w.kind === 'project' || w.kind === 'practical' ? WORK_ICONS[w.kind] : 'bulb'}
              title={w.title}
              detail={workLine(w)}
              badge={<Badge label={badge.label} tone={badge.tone} />}
            />
          );
        })}
      </Part>
      <Part title="From the teachers">
        {child.feedback.length === 0 ? <Body muted>No feedback written yet.</Body> : null}
        {child.feedback.map((f) => (
          <Row
            key={`${f.kind}-${f.activity_id}-${f.stage}-${f.at ?? ''}`}
            icon="chat"
            title={f.feedback}
            detail={[f.title, f.subject_name, f.by].filter(Boolean).join(' · ')}
          />
        ))}
      </Part>
    </Card>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={st.part}>
      <Type role="label">{title}</Type>
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  part: { gap: Space.xs },
});
