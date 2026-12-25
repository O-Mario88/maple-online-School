/** Which form a real build opens for an Activity of Integration. */
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { EAST } from './form-live.fixtures';
import { LiveActivityForm } from './LiveActivityForm';

const mockClasses = jest.fn();
const mockActivity = jest.fn();
const mockMe = jest.fn();
jest.mock('./form-api', () => ({ useFormClasses: () => mockClasses() }));
jest.mock('@/features/teacher/activities/activities-api', () => ({ useStaffActivity: () => mockActivity() }));
jest.mock('@/lib/auth/auth-context', () => ({ useMe: () => ({ data: { role: mockMe() } }) }));
jest.mock('./useLiveForm', () => ({ useLiveForm: () => ({}) }));
jest.mock('./ActivityFormPage', () => ({ ActivityFormPage: () => 'new form' }));
jest.mock('@/features/teacher/activities/ActivityBuilder', () => ({ ActivityBuilder: () => 'earlier form' }));

const open = (editing: number | null = null) => render(
  <Text>
    <LiveActivityForm editing={editing} startTab="details" />
  </Text>,
);

beforeEach(() => {
  mockClasses.mockReturnValue({ data: [EAST], error: null });
  mockActivity.mockReturnValue({ data: undefined, error: null });
  mockMe.mockReturnValue('teacher');
});

it('opens the new form for a teacher with classes', async () => {
  await open();
  expect(screen.getByText('new form')).toBeTruthy();
});

it('keeps the earlier form for a teacher who has no class of their own yet', async () => {
  mockClasses.mockReturnValue({ data: [], error: null });
  await open();
  expect(screen.getByText('earlier form')).toBeTruthy();
});

it('keeps the earlier form for Maple’s admins, whose activities belong to no school', async () => {
  mockMe.mockReturnValue('admin');
  mockClasses.mockReturnValue({ data: undefined, error: new Error('forbidden') });
  await open();
  expect(screen.getByText('earlier form')).toBeTruthy();
});

it('opens an activity where it was written', async () => {
  mockActivity.mockReturnValue({ data: { id: 4, kind: 'integration', form: null }, error: null });
  await open(4);
  expect(screen.getByText('earlier form')).toBeTruthy();
});
