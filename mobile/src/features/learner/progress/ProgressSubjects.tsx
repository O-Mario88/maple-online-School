/**
 * Subjects view of My Learning Progress:
 * Lists each of the learner's subjects with its four separate measures and a link to its subject page, and opens a
 * subject by topic: each topic's measures and its learning outcomes with the level a teacher last assessed, the
 * evidence behind it and how the learner's practice on it reads, and the school's construct record where it has one.
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Body, Button, Card, EmptyState, ErrorText, Loading, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { ConstructRecordView } from '@/features/curriculum/ConstructRecordView';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { subjectLook, ToneTile } from '@/features/learner/subjects/SubjectParts';
import {
  KIND_LABELS,
  type OutcomeProgress,
  outcomeLevel,
  type SubjectProgress,
  topicHref,
  type TopicProgress,
  evidenceHref,
  workHref,
} from '@/lib/curriculum/progress';
import { useSubjectProgress } from '@/lib/curriculum/progress-queries';
import { outcomeText } from '@/lib/curriculum/outcome-text';
import { dayMonthYear } from '@/lib/format/dates';

import { MeasureTiles } from './MeasureTiles';

const READINGS: Readonly<Record<string, string>> = {
  '': 'Not tried yet',
  check: 'Check your written answers',
  secure: 'Secure',
  developing: 'Developing',
  gap: 'Gap',
};

interface ProgressSubjectsProps {
  subjects: SubjectProgress[];
  /** The subject opened, by key, or null for the list. */
  open: string | null;
  onOpen: (key: string | null) => void;
}

export function ProgressSubjects({ subjects, open, onOpen }: ProgressSubjectsProps) {
  if (open !== null) return <SubjectDetail subjectKey={open} onBack={() => onOpen(null)} />;
  if (subjects.length === 0) {
    return (
      <EmptyState
        icon="book"
        title="No subjects yet"
        body="Your subjects appear here once you join a class or choose your subjects."
        action={<Button label="Set Up Learning" size="compact" onPress={() => router.push('/get-started')} />}
      />
    );
  }
  return (
    <View style={st.stack}>
      {subjects.map((s) => {
        const look = subjectLook(s.subject.name);
        return (
          <View key={s.subject.key} style={st.card}>
            <View style={st.cardHead}>
              <ToneTile icon={look.icon} tone={look.tone} size={42} />
              <View style={st.grow}>
                <Type role="sectionTitle">{s.subject.name}</Type>
                <Type role="meta">
                  {[levelLabel(s.subject.level.name), s.curriculum].filter(Boolean).join(' · ')}
                </Type>
              </View>
              <View style={st.actions}>
                <Button
                  label="Topics & Outcomes"
                  variant="secondary"
                  size="compact"
                  onPress={() => onOpen(s.subject.key)}
                />
                <Button
                  label="Subject Hub"
                  size="compact"
                  icon="arrowRight"
                  onPress={() =>
                    router.push({
                      pathname: '/learn/subjects/[key]',
                      params: { key: s.subject.key },
                    })
                  }
                />
              </View>
            </View>
            <MeasureTiles measures={s} compact />
          </View>
        );
      })}
    </View>
  );
}

function SubjectDetail({ subjectKey, onBack }: { subjectKey: string; onBack: () => void }) {
  const page = useSubjectProgress(subjectKey);
  return (
    <View style={st.stack}>
      <View style={st.crumbRow}>
        <Button label="All Subjects" icon="chevronLeft" variant="tertiary" size="compact" onPress={onBack} />
        {page.data ? (
          <View style={[st.actions, st.shrink]}>
            <Button
              label="Explore related careers"
              icon="map"
              variant="secondary"
              size="compact"
              onPress={() => router.push({ pathname: '/learn/careers', params: { tab: 'explorer', subject: page.data.subject.name } })}
            />
            <Button
              label={`Open ${page.data.subject.name} Hub`}
              icon="layers"
              variant="secondary"
              size="compact"
              onPress={() =>
                router.push({
                  pathname: '/learn/subjects/[key]',
                  params: { key: page.data.subject.key },
                })
              }
            />
          </View>
        ) : null}
      </View>

      {page.isPending ? <Loading label="Loading the subject" /> : null}
      {page.isError ? <ErrorText message={page.error.message} /> : null}

      {page.data ? (
        <>
          <View style={st.card}>
            <View style={st.cardHead}>
              <ToneTile
                icon={subjectLook(page.data.subject.name).icon}
                tone={subjectLook(page.data.subject.name).tone}
                size={44}
              />
              <View style={st.grow}>
                <Type role="sectionTitle">{page.data.subject.name}</Type>
                <Type role="meta">
                  {[levelLabel(page.data.subject.level.name), page.data.curriculum].filter(Boolean).join(' · ')}
                </Type>
              </View>
            </View>
            <MeasureTiles measures={page.data} />
          </View>

          {page.data.constructs ? (
            <Card
              title="Activities of Integration"
              subtitle="Your assessed work on each construct of the subject"
              icon="clipboard">
              <ConstructRecordView record={page.data.constructs} />
            </Card>
          ) : null}

          {page.data.topics.length === 0 ? (
            <Body muted>This subject has no verified topics yet.</Body>
          ) : null}

          {page.data.topics.map((t, idx) => (
            <TopicCard key={t.id} index={idx + 1} subjectKey={subjectKey} topic={t} />
          ))}
        </>
      ) : null}
    </View>
  );
}

function TopicCard({
  index,
  subjectKey,
  topic,
}: {
  index: number;
  subjectKey: string;
  topic: TopicProgress;
}) {
  return (
    <View style={st.card}>
      <View style={st.cardHead}>
        <View style={st.topicNum}>
          <Type role="label">{String(index)}</Type>
        </View>
        <View style={st.grow}>
          <Type role="cardTitle">{topic.name}</Type>
          <Type role="meta">{`${topic.learning_outcomes.length} learning outcomes`}</Type>
        </View>
        <Button
          label="Study Topic"
          variant="secondary"
          size="compact"
          icon="book"
          onPress={() => router.push(topicHref(subjectKey, topic.id))}
        />
      </View>

      <MeasureTiles measures={topic} compact />

      {topic.learning_outcomes.length === 0 ? (
        <Body muted>No learning outcomes on this topic yet.</Body>
      ) : (
        <View style={st.outcomesList}>
          {topic.learning_outcomes.map((o) => (
            <Outcome key={o.id} subjectKey={subjectKey} outcome={o} />
          ))}
        </View>
      )}
    </View>
  );
}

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
        <Icon
          name={outcome.level === 'demonstrating' ? 'check' : 'target'}
          size={IconSize.inline}
          color={outcome.level === 'demonstrating' ? Maple.successText : Maple.blue}
        />
        <View style={st.grow}>
          <Type role="label">{outcomeText(outcome)}</Type>
        </View>
        <Badge label={level.label} tone={level.tone} />
      </View>
      {outcome.evidence.map((e, i) => (
        <Tap
          key={`${e.activity_id}-${i}`}
          role="link"
          label={`Open ${e.title}`}
          onPress={() =>
            router.push(evidenceHref(e.kind, subjectKey, e.activity_id))
          }
          style={st.line}
          hoverStyle={st.lineHover}>
          <Type role="meta">{evidenceLine(e)}</Type>
        </Tap>
      ))}
      {practice ? (
        <Tap
          role="link"
          label={`Practise ${practice.title}`}
          onPress={() => router.push(workHref('exercise', subjectKey, practice.exercise_id))}
          style={st.line}
          hoverStyle={st.lineHover}>
          <Type role="meta" tone="muted">
            {`Practice: ${practice.title} · ${READINGS[practice.reading] ?? practice.reading}${practice.best === null ? '' : ` (best ${practice.best}%)`}`}
          </Type>
        </Tap>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  stack: { gap: Space.md },
  crumbRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Space.xs },
  card: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.md,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  shrink: { flexShrink: 1 },
  topicNum: {
    width: Space.xl,
    height: Space.xl,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  outcomesList: { gap: Space.xs },
  outcome: {
    gap: Space.xxs,
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs, flexWrap: 'wrap' },
  line: { paddingVertical: Space.xxs, paddingHorizontal: Space.sm, borderRadius: Radii.control },
  lineHover: { backgroundColor: Maple.blueSoft },
});
