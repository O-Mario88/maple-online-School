/**
 * The Subjects view of a learner's Progress page (docs/curriculum-cbc.md, 7c; specification §50): each subject's four
 * measures, then a subject opened by topic, each topic's measures and its learning outcomes with the level a teacher
 * last assessed, the evidence behind it and how the learner's practice on it reads.
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Button, Card, EmptyState, ErrorText, Loading, Tap, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { ConstructRecordView } from '@/features/curriculum/ConstructRecordView';
import { KIND_LABELS, type OutcomeProgress, outcomeLevel, type SubjectProgress, topicHref, type TopicProgress, workHref } from '@/lib/curriculum/progress';
import { useSubjectProgress } from '@/lib/curriculum/progress-queries';
import { dayMonthYear } from '@/lib/format/dates';

import { MeasureTiles } from './MeasureTiles';

const READINGS: Readonly<Record<string, string>> = { '': 'Not tried yet', check: 'Check your written answers', secure: 'Secure', developing: 'Developing', gap: 'Gap' };

interface ProgressSubjectsProps {
  subjects: SubjectProgress[];
  /** The subject opened, by key, or null for the list. */
  open: string | null;
  onOpen: (key: string | null) => void;
}

export function ProgressSubjects({ subjects, open, onOpen }: ProgressSubjectsProps) {
  if (open !== null) return <SubjectDetail subjectKey={open} onBack={() => onOpen(null)} />;
  if (subjects.length === 0) {
    return <EmptyState icon="book" title="No subjects yet" body="Your subjects appear here once you join a class or choose your subjects." />;
  }
  return (
    <>
      {subjects.map((s) => (
        <Card
          key={s.subject.key}
          title={s.subject.name}
          subtitle={[s.subject.level.name, s.curriculum].filter(Boolean).join(' · ')}
          icon="book"
          action={<Button label="Open" variant="secondary" size="compact" onPress={() => onOpen(s.subject.key)} />}>
          <MeasureTiles measures={s} compact />
        </Card>
      ))}
    </>
  );
}

function SubjectDetail({ subjectKey, onBack }: { subjectKey: string; onBack: () => void }) {
  const page = useSubjectProgress(subjectKey);
  return (
    <>
      <View style={st.row}>
        <Button label="All Subjects" icon="chevronLeft" variant="tertiary" size="compact" onPress={onBack} />
      </View>
      {page.isPending ? <Loading label="Loading the subject" /> : null}
      {page.isError ? <ErrorText message={page.error.message} /> : null}
      {page.data ? (
        <>
          <Card title={page.data.subject.name} subtitle={[page.data.subject.level.name, page.data.curriculum].filter(Boolean).join(' · ')} icon="book">
            <MeasureTiles measures={page.data} compact />
          </Card>
          {page.data.constructs ? (
            <Card title="Activities of Integration" subtitle="Your assessed work on each construct of the subject" icon="clipboard">
              <ConstructRecordView record={page.data.constructs} />
            </Card>
          ) : null}
          {page.data.topics.length === 0 ? <Body muted>This subject has no verified topics yet.</Body> : null}
          {page.data.topics.map((t) => (
            <TopicCard key={t.id} subjectKey={subjectKey} topic={t} />
          ))}
        </>
      ) : null}
    </>
  );
}

function TopicCard({ subjectKey, topic }: { subjectKey: string; topic: TopicProgress }) {
  return (
    <Card
      title={topic.name}
      icon="share"
      action={<Button label="Open Topic" variant="secondary" size="compact" onPress={() => router.push(topicHref(subjectKey, topic.id))} />}>
      <MeasureTiles measures={topic} compact />
      {topic.learning_outcomes.length === 0 ? <Body muted>No learning outcomes on this topic yet.</Body> : null}
      {topic.learning_outcomes.map((o) => (
        <Outcome key={o.id} subjectKey={subjectKey} outcome={o} />
      ))}
    </Card>
  );
}

/** "Developing in Sharing water fairly · Sarah N., 3 Dec 2026". */
function evidenceLine(e: OutcomeProgress['evidence'][number]): string {
  const who = [e.by, e.at ? dayMonthYear(e.at) : ''].filter(Boolean).join(', ');
  return `${outcomeLevel(e.level).label} in ${e.title || KIND_LABELS[e.kind] || 'an activity'}${who ? ` · ${who}` : ''}`;
}

function Outcome({ subjectKey, outcome }: { subjectKey: string; outcome: OutcomeProgress }) {
  const level = outcomeLevel(outcome.level);
  const practice = outcome.practice;
  return (
    <View style={st.outcome}>
      <View style={st.head}>
        <View style={st.grow}>
          <Type role="label">{[outcome.code, outcome.description].filter(Boolean).join(' ')}</Type>
        </View>
        <Badge label={level.label} tone={level.tone} />
      </View>
      {outcome.evidence.map((e, i) => (
        <Tap key={`${e.activity_id}-${i}`} role="link" label={`Open ${e.title}`} onPress={() => router.push(workHref(e.kind === 'activity_of_integration' ? 'integration' : e.kind, subjectKey, e.activity_id))} style={st.line} hoverStyle={st.lineHover}>
          <Type role="meta">{evidenceLine(e)}</Type>
        </Tap>
      ))}
      {practice ? (
        <Tap role="link" label={`Practise ${practice.title}`} onPress={() => router.push(workHref('exercise', subjectKey, practice.exercise_id))} style={st.line} hoverStyle={st.lineHover}>
          <Type role="meta" tone="muted">
            {`Practice: ${practice.title} · ${READINGS[practice.reading] ?? practice.reading}${practice.best === null ? '' : ` (best ${practice.best}%)`}`}
          </Type>
        </Tap>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row' },
  grow: { flex: 1, minWidth: 0 },
  outcome: { gap: Space.xxs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, flexWrap: 'wrap' },
  line: { paddingVertical: Space.xxs, paddingHorizontal: Space.xxs, borderRadius: Radii.control },
  lineHover: { backgroundColor: Maple.blueSoft },
});
