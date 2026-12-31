/**
 * A topic workspace, the Topic Explorer's view of one topic (docs/curriculum-cbc.md phase 4): a hero with the class,
 * subject and competency and the topic's planned learning activities handed in (7c's measure); what the learner will
 * learn, the topic's learning outcomes, with where the topic sits when they come from a syllabus Maple holds (Maple's
 * adaptation labelled as Maple's) and marked awaiting verification otherwise; the seven-step learning journey
 * (learning-journey.ts), each step opening the first thing still to do; the topic's approved chapter of Maple's
 * learner's book (docs/curriculum-ncdc.md N6d), read first and never its teacher's guide; then its recorded
 * lessons; the resources the curriculum review placed on it, each with what the reviewer decided, the parts that
 * sit here and how many outcomes they cover; the exercises that practise it, each opening here (?exercise=); and the
 * past paper questions that test it, with each paper's label. The topic sits in the address (?topic=), so Back from a
 * reader, lesson or paper returns here.
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, ErrorText, Loading, ProgressBar, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import type { TopicProgress as TopicMeasures } from '@/lib/curriculum/progress';
import { useSubjectProgress } from '@/lib/curriculum/progress-queries';
import { choiceLine, SCHOOL_CHOICE_LABEL } from '@/lib/curriculum/topic-choice';
import { outcomeText } from '@/lib/curriculum/outcome-text';
import { constructsBadge, constructsLine } from '@/lib/curriculum/topic-constructs';

import { ExerciseWorkspace } from './ExerciseWorkspace';
import { journeyProgress, learningJourney, type JourneyStep, type JourneyTarget } from './learning-journey';
import { ExerciseRow, Heading, LessonRow, QuestionRow, ResourceRow, RowList } from './SubjectParts';
import { openResource, useSubjectTopic } from './subjects-api';
import { alignmentBadge, paperHref, resourceLine, syllabusBadge, syllabusLine, type TopicPage } from './topic-workspace';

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
  const measures = useSubjectProgress(subjectKey).data?.topics.find((t) => t.id === topic);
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
      {page.data ? <Workspace page={page.data} progress={progress} measures={measures} /> : null}
    </View>
  );
}

/** A chapter of Maple's own book reaches a topic only once it passes all four stages of the academic review (N6c). */
const CHAPTER_BADGE = { label: 'Academically Approved', tone: 'good' } as const;

interface WorkspaceProps {
  page: TopicPage;
  progress: ReadonlyMap<string, number>;
  measures: TopicMeasures | undefined;
}

function Workspace({ page, progress, measures }: WorkspaceProps) {
  const chapter = page.chapter;
  const resources = page.resources.filter((r) => r.id !== chapter?.id);
  const nothing = (chapter ? 1 : 0) + page.lessons.length + resources.length + page.questions.length + page.exercises.length === 0;
  return (
    <View style={st.stack}>
      <Hero page={page} measures={measures} />
      <Outcomes page={page} />
      <Journey page={page} steps={learningJourney(page, progress, measures)} />
      {nothing ? <Type role="bodySecondary">Nothing on this topic yet. Lessons, resources, exercises and past paper questions appear here as your teachers and Maple add them.</Type> : null}
      {chapter ? (
        <View style={st.stack}>
          <Heading icon="book" title="Maple’s Learner’s Book" />
          <RowList>
            <ResourceRow id={chapter.id} title={chapter.title} contentType="textbook" detail="The chapter for this topic" percent={progress.get(chapter.id) ?? null} badge={CHAPTER_BADGE} />
          </RowList>
        </View>
      ) : null}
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
      {resources.length > 0 ? (
        <View style={st.stack}>
          <Heading icon="layers" title={`Resources (${resources.length})`} />
          <RowList>
            {resources.map((r) => (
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

/** The class and subject, the topic's competency, and its planned learning activities handed in when it has some. */
function Hero({ page, measures }: { page: TopicPage; measures: TopicMeasures | undefined }) {
  const done = journeyProgress(measures);
  const competency = page.syllabus?.competency ?? '';
  return (
    <View style={st.hero}>
      <Type role="eyebrow">{`${page.subject.level.name} · ${page.subject.name}`}</Type>
      {competency ? <Type role="body">{competency}</Type> : null}
      {done ? (
        <View style={st.heroBar}>
          <ProgressBar label="Your progress on this topic" value={done.share} />
          <Type role="meta">{done.line}</Type>
        </View>
      ) : null}
    </View>
  );
}

/** Where a journey step goes: the item in the reader or player, a workspace on the subject's page, a past paper, or Progress. */
function go(page: TopicPage, target: JourneyTarget) {
  switch (target.kind) {
    case 'resource':
      return openResource({ kind: 'item', id: target.id });
    case 'lesson':
      return openResource({ kind: 'lesson', id: target.id });
    case 'exercise':
      return router.setParams({ exercise: String(target.id) });
    case 'activity':
      return router.setParams({ tab: 'activities', topic: undefined, activity: String(target.id) });
    case 'practical':
      return router.setParams({ tab: 'practicals', topic: undefined, practical: String(target.id) });
    case 'project':
      return router.setParams({ tab: 'projects', topic: undefined, project: String(target.id) });
    case 'question': {
      const q = page.questions[target.index];
      return q ? router.push(paperHref(q.paper)) : undefined;
    }
    case 'progress':
      return router.push({ pathname: '/learn/progress', params: { view: 'subjects', subject: page.subject.key } });
  }
}

/** The seven steps, in order; a step with nothing on the topic yet says so and opens nothing. */
function Journey({ page, steps }: { page: TopicPage; steps: JourneyStep[] }) {
  return (
    <View style={st.journey}>
      <Type role="label">Your learning journey</Type>
      {steps.map(({ target, ...step }) => (
        <View key={step.key} style={st.step} accessible={!target} accessibilityLabel={`Step ${step.number}: ${step.title}. ${step.status}`}>
          <View style={[st.stepNumber, step.complete ? st.stepDone : null]}>
            {step.complete ? <Icon name="check" size={14} color={Maple.successText} /> : <Type role="label">{String(step.number)}</Type>}
          </View>
          <Icon name={step.icon} size={20} color={target ? Maple.blue : Maple.faint} />
          <View style={st.grow}>
            <Type role="body">{step.title}</Type>
            <Type role="meta">{`${step.detail} · ${step.status}`}</Type>
          </View>
          {target ? (
            <Button label={step.action} variant="secondary" size="compact" accessibilityHint={`${step.title}: ${step.status}`} onPress={() => go(page, target)} />
          ) : null}
        </View>
      ))}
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
  // A learner sees the constructs the topic counts towards; which are still awaited is the school's concern.
  const constructs = syllabus?.constructs && syllabus.constructs.items.length > 0 ? syllabus.constructs : null;
  return (
    <View style={st.outcomes}>
      <View style={st.outcomesHead}>
        <Type role="label">What you will learn</Type>
        <Badge label={badge.label} tone={badge.tone} />
        {syllabus?.choice ? <Badge label={SCHOOL_CHOICE_LABEL} tone="info" /> : null}
        {constructs ? <Badge label={constructsBadge(constructs)} tone="accent" /> : null}
      </View>
      {where ? <Type role="meta">{where}</Type> : null}
      {syllabus?.choice ? <Type role="meta">{choiceLine(syllabus.choice)}</Type> : null}
      {constructs ? <Type role="meta">{`End-of-cycle assessment · ${constructsLine(constructs)}`}</Type> : null}
      {syllabus?.basis === 'maple_adaptation' ? <Type role="meta">Maple&apos;s competency-based adaptation of the NCDC syllabus. It is not an official NCDC document.</Type> : null}
      {page.verified ? null : <Type role="meta">Maple has not yet checked these against the NCDC syllabus, so take them as a guide.</Type>}
      {page.outcomes.map((o) => (
        <View key={o.id} style={st.outcome}>
          <Icon name="check" size={16} color={Maple.blue} />
          <Type role="bodySecondary" style={st.grow}>
            {syllabus ? o.description : outcomeText(o)}
          </Type>
        </View>
      ))}
    </View>
  );
}

/** The round mark holding a step's number. */
const STEP_MARK = 28;

const st = StyleSheet.create({
  stack: { gap: Space.md },
  row: { flexDirection: 'row' },
  grow: { flex: 1, minWidth: 0 },
  outcomes: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  outcomesHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  outcome: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  hero: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  heroBar: { gap: Space.xxs, paddingTop: Space.xs },
  journey: { gap: Space.xs },
  step: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.sm, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  stepNumber: { width: STEP_MARK, height: STEP_MARK, alignItems: 'center', justifyContent: 'center', borderRadius: STEP_MARK / 2, backgroundColor: Maple.blueSoft },
  stepDone: { backgroundColor: Maple.successSoft },
});
