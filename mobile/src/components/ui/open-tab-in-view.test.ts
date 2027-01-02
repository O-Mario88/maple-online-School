/** Rows of tabs that open on a tab nobody pressed (from a link, or a button elsewhere) scroll to it on a phone. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROWS = [
  'learner/subjects/SubjectWorkspaceHeader.tsx',
  'learner/work/WorkHead.tsx',
  'learner/work/EditorCard.tsx',
  'learner/progress/LearnerProgressScreen.tsx',
  'learner/feedback/MarkedHead.tsx',
  'learner/activity/ActivityHead.tsx',
  'learner/plan/PersonalizedPlanScreen.tsx',
  'learner/careers/CompassViews.tsx',
  'teacher/squads/TabStrip.tsx',
  'teacher/assignments/TeacherAssignmentsHubScreen.tsx',
  'teacher/grading/TeacherGradingScreen.tsx',
  'teacher/class-spaces/TeacherClassSpacesScreen.tsx',
  'teacher/learners/TeacherLearnersScreen.tsx',
  'teacher/marking/SubmissionCard.tsx',
  'school/academics/StructureParts.tsx',
  'teacher/calendar/TeacherCalendarScreen.tsx',
];

/** Rows drawn by the shared UnderTabs, which hands each tab's place on. */
const UNDER_TABS = ['parent/academics/AcademicsViews.tsx', 'school/kit/HubKit.tsx'];

it.each(ROWS)('%s keeps its open tab in sight', (file) => {
  const source = readFileSync(join(__dirname, '../../features', file), 'utf8');
  expect(source).toMatch(/const \[strip, placed\] = useOpenTabInView\(/);
  expect(source).toMatch(/ref=\{strip\}/);
  expect(source).toMatch(/onLayout=\{placed\(/);
});

it.each(UNDER_TABS)('%s keeps its open tab in sight', (file) => {
  const source = readFileSync(join(__dirname, '../../features', file), 'utf8');
  expect(source).toMatch(/const \[strip, placed\] = useOpenTabInView\(/);
  expect(source).toMatch(/<ScrollView ref=\{strip\} horizontal/);
  expect(source).toMatch(/placed=\{placed\}/);
});
