/**
 * A topic workspace, the Topic Explorer's view of one topic (docs/curriculum-cbc.md phase 4): the topic's
 * learning outcomes, with the competency and where the topic sits when they come from a syllabus Maple holds (Maple's
 * adaptation labelled as Maple's) and marked awaiting verification otherwise; its recorded
 * lessons; the resources the curriculum review placed on it, each with what the reviewer decided, the parts that
 * sit here and how many outcomes they cover; the exercises that practise it, each opening here (?exercise=); and the
 * past paper questions that test it, with each paper's label. The topic sits in the address (?topic=), so Back from a
 * reader, lesson or paper returns here.
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Badge, Button, ErrorText, Loading, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';

import { ExerciseWorkspace } from './ExerciseWorkspace';
import { ExerciseRow, Heading, LessonRow, QuestionRow, ResourceRow, RowList } from './SubjectParts';
import { useSubjectTopic } from './subjects-api';
import { alignmentBadge, resourceLine, syllabusBadge, syllabusLine, type TopicPage } from './topic-workspace';

interface TopicWorkspaceProps {
  subjectKey: string;
  topic: number;
  name: string;
  /** The exercise open in the address, practised here in the topic. */
  exercise: number | null;
  progress: ReadonlyMap<string, number>;
}

export function TopicWorkspace({ subjectKey, topic, name, exercise, progress }: TopicWorkspaceProps) {
  const page = useSubjectTopic(subjectKey, topic);
  if (exercise !== null) return <ExerciseWorkspace subjectKey={subjectKey} exercise={exercise} inTopic />;
  return (
    <View style={st.stack}>
      <Heading icon="target" title={name} action={<Button label="All topics" variant="tertiary" size="compact" onPress={() => router.setParams({ topic: undefined })} />} />
      {page.isPending ? <Loading label="Loading the topic" /> : null}
      {page.isError ? (
        <View style={st.stack}>
          <ErrorText message={page.error.message} />
          <View style={st.row}>
            <Button label="Try again" variant="secondary" size="compact" onPress={() => void page.refetch()} />
          </View>
        </View>
      ) : null}
      {page.data ? <Workspace page={page.data} progress={progress} /> : null}
    </View>
  );
}

function Workspace({ page, progress }: { page: TopicPage; progress: ReadonlyMap<string, number> }) {
  const nothing = page.lessons.length + page.resources.length + page.questions.length + page.exercises.length === 0;
  return (
    <View style={st.stack}>
      <Outcomes page={page} />
      {nothing ? <Type role="bodySecondary">Nothing on this topic yet. Lessons, resources, exercises and past paper questions appear here as your teachers and Maple add them.</Type> : null}
      {page.lessons.length > 0 ? (
        <View style={st.stack}>
          <Heading icon="play" title={`Recorded Lessons (${page.lessons.length})`} />
          <RowList>
            {page.lessons.map((l) => (
              <LessonRow key={l.id} lesson={l} />
            ))}
          </RowList>
        </View>
      ) : null}
      {page.resources.length > 0 ? (
        <View style={st.stack}>
          <Heading icon="layers" title={`Resources (${page.resources.length})`} />
          <RowList>
            {page.resources.map((r) => (
              <ResourceRow key={r.id} id={r.id} title={r.title} contentType={r.content_type} detail={resourceLine(r, page.outcomes.length)} percent={progress.get(r.id) ?? null} badge={alignmentBadge(r.alignment)} />
            ))}
          </RowList>
        </View>
      ) : null}
      {page.exercises.length > 0 ? (
        <View style={st.stack}>
          <Heading icon="edit" title={`Exercises (${page.exercises.length})`} />
          <RowList>
            {page.exercises.map((e) => (
              <ExerciseRow key={e.id} exercise={e} />
            ))}
          </RowList>
        </View>
      ) : null}
      {page.questions.length > 0 ? (
        <View style={st.stack}>
          <Heading icon="doc" title={`Past Paper Questions (${page.questions.length})`} />
          <RowList>
            {page.questions.map((q) => (
              <QuestionRow key={q.id} question={q} />
            ))}
          </RowList>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The topic's learning outcomes. From a syllabus Maple holds they come with the competency and where the topic sits,
 * Maple's adaptation labelled as Maple's; otherwise they are said plainly to be unchecked.
 */
function Outcomes({ page }: { page: TopicPage }) {
  const { syllabus } = page;
  if (page.outcomes.length === 0 && !syllabus) return <Type role="bodySecondary">The curriculum lists no learning outcomes for this topic yet.</Type>;
  const badge = syllabus ? syllabusBadge(syllabus) : { label: 'Awaiting verification', tone: 'warning' as const };
  const where = syllabus ? syllabusLine(syllabus) : '';
  return (
    <View style={st.outcomes}>
      <View style={st.outcomesHead}>
        <Type role="label">Learning outcomes</Type>
        <Badge label={badge.label} tone={badge.tone} />
      </View>
      {syllabus?.competency ? <Type role="body">{syllabus.competency}</Type> : null}
      {where ? <Type role="meta">{where}</Type> : null}
      {syllabus?.basis === 'maple_adaptation' ? <Type role="meta">Maple&apos;s competency-based adaptation of the NCDC syllabus. It is not an official NCDC document.</Type> : null}
      {page.verified ? null : <Type role="meta">Maple has not yet checked these against the NCDC syllabus, so take them as a guide.</Type>}
      {page.outcomes.map((o) => (
        <View key={o.id} style={st.outcome}>
          <View style={st.dot} />
          <Type role="bodySecondary" style={st.grow}>
            {o.code && !syllabus ? `${o.code}  ${o.description}` : o.description}
          </Type>
        </View>
      ))}
    </View>
  );
}

/** The dot before each outcome. */
const DOT = 6;

const st = StyleSheet.create({
  stack: { gap: Space.md },
  row: { flexDirection: 'row' },
  grow: { flex: 1, minWidth: 0 },
  outcomes: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  outcomesHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  outcome: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  dot: { width: DOT, height: DOT, marginTop: Space.xs, borderRadius: Radii.pill, backgroundColor: Maple.blue },
});
