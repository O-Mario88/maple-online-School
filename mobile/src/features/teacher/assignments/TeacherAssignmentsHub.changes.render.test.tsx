/** A draft can be opened and thrown away, and set work opened and withdrawn, from its card (acceptance audit A27). */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { assignmentBuilder } from '@/mock/teacher-assignment-new';
import { speedGrader } from '@/mock/teacher-speed-grader';

import { SampleTeacherAssignmentsHubScreen } from './TeacherAssignmentsHubScreen';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));
jest.mock('@/lib/curriculum/queries', () => ({ useProgramme: () => ({ data: undefined }) }));
jest.mock('@/features/command/alignment/alignment-api', () => ({ useTopics: () => ({ data: [] }) }));
jest.mock('@/features/teacher/activities/activities-api', () => ({ ...jest.requireActual('@/features/teacher/activities/activities-api'), useTopicOutcomes: () => ({ outcomes: [] }) }));
jest.mock('./assignment-builder-api', () => ({ useAttachable: () => ({ data: [], isError: false }) }));

const work = assignmentBuilder.assignments;
const set = work.find((a) => a.published)?.title ?? '';
const draft = { ...work[0], title: 'My unfinished draft', published: false };

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <SampleTeacherAssignmentsHubScreen builder={{ ...assignmentBuilder, assignments: [draft, ...work] }} grader={speedGrader} />
    </SafeAreaProvider>,
  );

it('withdraws set work once the teacher says why', async () => {
  await draw();
  const before = screen.getAllByText('Published').length;
  await fireEvent.press(screen.getByLabelText(`Withdraw ${set}`));
  const box = within(screen.getByTestId('drawer-box'));
  expect(box.getByRole('button', { name: 'Withdraw it and tell them' }).props.accessibilityState?.disabled).toBe(true);
  await fireEvent.changeText(box.getByLabelText('Why (learners see this)'), 'I set the wrong page.');
  await fireEvent.press(box.getByRole('button', { name: 'Withdraw it and tell them' }));
  await waitFor(() => expect(screen.queryByTestId('drawer-box')).toBeNull());
  expect(screen.getByText('Withdrawn')).toBeTruthy();
  expect(screen.getAllByText('Published')).toHaveLength(before - 1);
  expect(screen.queryByLabelText(`Withdraw ${set}`)).toBeNull();
});

it('deletes a draft, which offers no marking', async () => {
  await draw();
  const drafts = screen.getByRole('tab', { name: /^Drafts/ });
  await fireEvent.press(drafts);
  expect(screen.getByText(draft.title)).toBeTruthy();
  expect(screen.queryByText('Mark Submissions')).toBeNull();
  await fireEvent.press(screen.getByLabelText(`Delete ${draft.title}`));
  await fireEvent.press(screen.getByRole('button', { name: 'Delete the draft' }));
  await waitFor(() => expect(screen.queryByText(draft.title)).toBeNull());
});

it('opens a draft in the form with what was saved', async () => {
  await draw();
  await fireEvent.press(screen.getByRole('tab', { name: /^Drafts/ }));
  await fireEvent.press(screen.getAllByText('Edit')[0]);
  expect(screen.getByText('Edit Assignment')).toBeTruthy();
  expect(screen.getByDisplayValue(draft.title)).toBeTruthy();
});
