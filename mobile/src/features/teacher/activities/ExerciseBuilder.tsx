/**
 * Create Assignment for an exercise (`/teach/assignments/new?type=exercise`, docs/curriculum-cbc.md phase 5d): the
 * class and subject from Maple's programme, where it goes (after a lesson or a sub-topic), the topic and the one learning
 * outcome it practises, its difficulty, and up to 20 questions with their answer keys. A draft keeps what is there so far; publishing needs the outcome and a
 * question. Once a learner has tried it, it can only be archived. `&exercise=ID` reopens one.
 */
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, Body, Button, Card, Chip, ErrorText, Field, Loading, Screen, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTopics } from '@/features/command/alignment/alignment-api';
import { useProgramme } from '@/lib/curriculum/queries';
import { toast } from '@/lib/toast';

import { useTopicOutcomes } from './activities-api';
import { levelOfClass, SubjectPick, useSchoolChoice } from './ActivityBuilder';
import { DIFFICULTIES, DIFFICULTY_LABELS, emptyExerciseForm, exerciseFromSaved, exerciseProblems, MAX_QUESTIONS, toExerciseInput, topicChoice, untied, type Difficulty, type ExerciseForm, type StaffExercise } from './exercise-form';
import { ExercisePlaceCard } from './ExercisePlaceCard';
import { useExercisePlaces, useExerciseWriting, useStaffExercise } from './exercises-api';
import { Pick } from './FormParts';
import { QuestionList } from './QuestionEditor';

const COUNTRY = 'UG';
const TITLE = 'Create Assignment';
const SUBTITLE = 'Exercise: short practice on one learning outcome, marked as learners go';
const MARKING = '/teach/grading?tab=activities&kind=exercise' as Href;

export function ExerciseBuilder({ editing }: { editing: number | null }) {
  const existing = useStaffExercise(editing);
  if (editing !== null && !existing.data) {
    return (
      <Screen back title={TITLE} subtitle={SUBTITLE}>
        {existing.error ? <ErrorText message={existing.error.message} /> : <Loading label="Loading the exercise" />}
      </Screen>
    );
  }
  // Not keyed by id: a new draft's first save gives it an id, and the form keeps its place.
  return <ExerciseEditor saved={existing.data ?? null} />;
}

function ExerciseEditor({ saved }: { saved: StaffExercise | null }) {
  const programme = useProgramme(COUNTRY);
  const levels = programme.data?.tracks.flatMap((t) => t.levels) ?? [];
  const [form, setForm] = useState<ExerciseForm>(() => (saved ? exerciseFromSaved(saved) : emptyExerciseForm()));
  const [levelId, setLevelId] = useState<number | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const { save, archive } = useExerciseWriting();
  const school = useSchoolChoice(saved);
  const { outcomes } = useTopicOutcomes(form.topic === null ? [] : [form.topic]);
  const shownLevel = levelId ?? levelOfClass(levels, form.classLevel);
  const level = levels.find((l) => l.id === shownLevel);
  const set = (patch: Partial<ExerciseForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setProblems([]);
  };
  const archived = saved?.status === 'archived';
  // Learners' tries are marked against these questions, so a tried exercise is only ever archived.
  const locked = archived || Boolean(saved?.tried);

  const submit = async (publish: boolean) => {
    const wrong = [...exerciseProblems(form, publish), ...(school.problem ? [school.problem] : [])];
    setProblems(wrong);
    if (wrong.length > 0) return;
    try {
      const e = await save.mutateAsync({ id: saved?.id ?? null, body: toExerciseInput(form, publish, school.id) });
      toast(saved?.status === 'published' ? 'Changes saved.' : publish ? 'Exercise published to the class.' : 'Draft saved.');
      if (publish) router.replace(MARKING);
      else if (!saved) router.setParams({ exercise: String(e.id) });
    } catch {
      // The API's reason shows under the buttons.
    }
  };

  const close = async () => {
    if (!saved) return;
    try {
      await archive.mutateAsync(saved.id);
      toast('Exercise archived. Learners who tried it can still read their tries.');
      router.replace(MARKING);
    } catch {
      // The API's reason shows under the buttons.
    }
  };

  return (
    <Screen back title={TITLE} subtitle={SUBTITLE}>
      {archived ? <Banner tone="info" title="This exercise is archived" body="Learners who tried it can still read their tries. It can’t be changed." /> : null}
      {!archived && saved?.tried ? <Banner tone="info" title="Learners have tried this exercise" body="Their tries are marked against these questions, so it can’t be rewritten. Archive it and write a new one." /> : null}
      <Card title="Class and subject" icon="school">
        {school.options.length > 0 ? (
          <Pick title="School">
            {school.options.map((s) => (
              <Chip key={s.id} label={s.name} selected={school.id === s.id} onPress={() => { school.setId(s.id); set({ lesson: null }); }} />
            ))}
          </Pick>
        ) : null}
        <Pick title="Level">
          {levels.map((l) => (
            <Chip key={l.id} label={l.name} selected={shownLevel === l.id} onPress={() => setLevelId(l.id)} />
          ))}
        </Pick>
        {programme.isPending ? <Loading label="Loading the curriculum" /> : null}
        {level ? (
          <Pick title="Class">
            {level.classes.map((c) => (
              <Chip key={c.id} label={c.name} selected={form.classLevel === c.id} onPress={() => set({ classLevel: c.id, subject: null, lesson: null, topic: null, outcome: null, questions: untied(form.questions) })} />
            ))}
          </Pick>
        ) : null}
        <SubjectPick level={level} form={form} onPick={(subject) => set({ subject, lesson: null, topic: null, outcome: null, questions: untied(form.questions) })} />
      </Card>
      <Card title="The exercise" icon="edit">
        <Field label="Title" value={form.title} onChangeText={(title) => set({ title })} maxLength={200} placeholder="e.g. Comparing fractions" />
        <Field label="Instructions" hint="Optional: what learners do, shown above the questions." value={form.instructions} onChangeText={(instructions) => set({ instructions })} multiline maxLength={2000} />
        <Segmented<Difficulty> label="Difficulty" options={DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] }))} value={form.difficulty} onChange={(difficulty) => set({ difficulty })} />
      </Card>
      <ExercisePlaceCard form={form} school={school.id} savedLesson={saved?.lesson_id ? { id: saved.lesson_id, title: saved.lesson_title } : null} set={set} />
      <OutcomeCard form={form} set={set} />
      <Card title="Questions" icon="list" subtitle={`Up to ${MAX_QUESTIONS}. Learners see the answers, model answers and explanations only after they check their work.`}>
        <QuestionList questions={form.questions} outcomes={outcomes} own={form.outcome} onChange={(questions) => set({ questions })} />
      </Card>
      {problems.length > 0 ? <Banner tone="warning" title="Before you save" body={problems.join('\n')} /> : null}
      <ErrorText message={save.error?.message ?? archive.error?.message} />
      {archived ? null : (
        <View style={styles.actions}>
          {saved?.status === 'published' ? (
            <Button label="Archive" variant="tertiary" icon="folder" onPress={close} busyLabel="Archiving…" />
          ) : (
            <Button label="Save Draft" variant="secondary" icon="check" onPress={() => submit(false)} busyLabel="Saving…" />
          )}
          {locked ? null : <Button label={saved?.status === 'published' ? 'Save Changes' : 'Publish to Class'} icon="send" onPress={() => submit(true)} busyLabel="Publishing…" />}
        </View>
      )}
    </Screen>
  );
}

function OutcomeCard({ form, set }: { form: ExerciseForm; set: (patch: Partial<ExerciseForm>) => void }) {
  const topics = useTopics(form.classLevel, form.subject);
  const places = useExercisePlaces(form.classLevel, form.subject);
  const { outcomes, loading } = useTopicOutcomes(form.topic === null ? [] : [form.topic]);
  return (
    <Card title="Topic and outcome" icon="target" subtitle="Outcomes come from Maple’s curriculum and are awaiting verification against the NCDC syllabus.">
      {form.subject === null ? <Body muted>Choose the class and subject to see its topics.</Body> : null}
      {form.subject !== null && topics.isPending ? <Loading label="Loading the topics" /> : null}
      {form.subject !== null && topics.data?.length === 0 ? <Body muted>This class has no topics in this subject yet.</Body> : null}
      {(topics.data ?? []).length > 0 ? (
        <Pick title="Topic it practises">
          {(topics.data ?? []).map((t) => (
            <Chip key={t.id} label={topicChoice(t, places.data, form.spot)} selected={form.topic === t.id} onPress={() => set({ topic: t.id, outcome: null, questions: untied(form.questions) })} />
          ))}
        </Pick>
      ) : null}
      {loading && form.topic !== null ? <Loading label="Loading the outcomes" /> : null}
      {form.topic !== null && !loading && outcomes.length === 0 ? <Body muted>This topic has no learning outcomes yet, so the exercise can be saved as a draft but not published.</Body> : null}
      {outcomes.length > 0 ? (
        <Pick title="Learning outcome">
          {outcomes.map((o) => (
            <Chip key={o.id} label={o.description} selected={form.outcome === o.id} onPress={() => set({ outcome: o.id })} />
          ))}
        </Pick>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Spacing.two },
});
