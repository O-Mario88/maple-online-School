/**
 * The records the CBC journeys need and the design sample doesn't hold: an outcome on the subject's first topic, a
 * project and an exercise. The design teacher writes the project and the exercise through the API, as a teacher
 * would; an outcome comes from a syllabus, which nobody writes in the app, so it is stored directly. All of them are
 * removed afterwards, with anything the learner saved for them, so the suite can run again on the same database.
 */
import { accessToken, API } from './kit';
import { sql } from './records';

export interface Item {
  id: number;
  title: string;
}
export interface SubjectRow {
  key: string;
  name: string;
  subject: number | null;
  class: number | null;
  level: { id: number; name: string };
}

const whole = (n: number | null) => Math.trunc(n ?? 0);

/** The class's school: the design teacher teaches at more than one, so what is written names it. */
export const schoolOf = (subject: SubjectRow): number => Number(sql(`SELECT institution_id FROM classes_class WHERE id = ${whole(subject.class)}`).trim());

/** Posts as the given account; the caller reads the answer. */
export const post = async (token: string, path: string, body: string) =>
  fetch(`${API}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body });

async function writeAsTeacher(path: string, body: object, title: string): Promise<Item> {
  const res = await post(await accessToken('TEACHER'), path, JSON.stringify(body));
  const answer = await res.text();
  const id = res.status === 201 ? (JSON.parse(answer) as { id?: number }).id : undefined;
  if (!id) throw new Error(`The design teacher could not write "${title}" (${res.status} ${answer.slice(0, 200)}).`);
  return { id, title };
}

/** The outcome's curriculum is the one its class level follows: the design's own topics don't name theirs. */
export function writeOutcome(topic: number): number {
  const id = sql(`INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id)
    SELECT 'Journey check: explains the idea with an example', v.id, t.id
    FROM curriculum_topic t JOIN curriculum_classlevel l ON l.id = t.class_level_id
    JOIN curriculum_curriculumversion v ON v.id = t.version_id OR (t.version_id IS NULL AND v.is_active AND v.education_level_id = l.level_id)
    WHERE t.id = ${whole(topic)} ORDER BY v.id LIMIT 1 RETURNING id`);
  return Number(id.trim().split('\n')[0]);
}

/** A one-person project on the outcome, with one milestone, published to the class. */
export function writeProject(subject: SubjectRow, topic: number, outcome: number, title: string): Promise<Item> {
  const descriptors = { further_practice: 'Compares with help', developing: 'Compares most results', demonstrating: 'Compares and explains every result' };
  return writeAsTeacher(
    '/api/v1/activities/',
    {
      kind: 'project',
      title,
      school_id: schoolOf(subject),
      framing: 'Observe one thing at home for a week.',
      class_level_id: subject.level.id,
      subject_id: subject.subject,
      scenario: 'Your class wants to know what changes in a week.',
      supporting_info: 'Write down what you see each day.',
      expected_output: 'A short report with a table',
      topic_ids: [topic],
      competency_ids: [outcome],
      element_ids: [],
      project: {
        type: 'research',
        grouping: 'individual',
        objectives: ['Keep a record for a week'],
        weeks: 1,
        reflection_prompt: 'What would you do differently?',
        milestones: [{ title: 'Record the week', evidence_kind: 'research_notes' }],
      },
      rubric: { objective: 'Uses a record as evidence', criteria: [{ name: 'Explains the record', competency_id: outcome, evidence: 'Their report', descriptors, max_marks: 10 }] },
      publish: true,
    },
    title,
  );
}

/** A one-question exercise on the outcome, as the API takes it. */
export const exerciseBody = (subject: SubjectRow, topic: number, outcome: number, title: string) => ({
  title,
  school_id: schoolOf(subject),
  instructions: 'Answer the question, then check your work.',
  class_level_id: subject.level.id,
  subject_id: subject.subject,
  topic_id: topic,
  outcome_id: outcome,
  difficulty: 'standard',
  questions: [{ type: 'multiple_choice', prompt: 'Which one is a gas?', options: ['Oxygen', 'Iron'], answer: 0, explanation: 'Oxygen is a gas.' }],
  publish: true,
});

export const EXERCISES = '/api/v1/activities/exercises/';
export const writeExercise = (body: ReturnType<typeof exerciseBody>) => writeAsTeacher(EXERCISES, body, body.title);

export function removeExercise(id: number): void {
  const n = whole(id);
  sql(`DELETE FROM exercise_attempts WHERE exercise_id = ${n}`);
  sql(`DELETE FROM exercise_questions WHERE exercise_id = ${n}`);
  sql(`DELETE FROM exercises WHERE id = ${n}`);
}

/** The project goes with its brief, milestones and teams; its rubric was written for it alone. */
export function removeProject(id: number): void {
  sql(`WITH gone AS (DELETE FROM learning_activities WHERE id = ${whole(id)} RETURNING rubric_id)
    SELECT set_config('maple.journey_rubric', rubric_id::text, false) FROM gone;
    DELETE FROM assessment_rubrics WHERE id = NULLIF(current_setting('maple.journey_rubric', true), '')::bigint`);
}

export function removeOutcome(id: number): void {
  sql(`DELETE FROM curriculum_topiccompetency WHERE id = ${whole(id)}`);
}
