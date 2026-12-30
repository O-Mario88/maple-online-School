/** The Counselling page for a teacher the school named (acceptance audit A68): their own page, without the school's menu. */
import { render, screen } from '@testing-library/react-native';

import { LiveCounselling } from './LiveCounselling';

let mockPortal = 'teacher';
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: mockPortal }) }));
jest.mock('@/lib/inbox/queries', () => ({ useUnreadCount: () => ({ data: 0 }) }));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Timothy Okot', role: 'teacher', children: [], memberships: [{ status: 'active', role: 'subject_teacher', institution_id: 32, institution_name: 'Acceptance High School', counsels: true }] } }),
}));
jest.mock('@/features/school/kit/AdminKit', () => {
  const { Text } = jest.requireActual('react-native');
  return { ...jest.requireActual('@/features/school/kit/AdminKit'), AdminDesk: () => <Text>School menu</Text>, AdminPhone: () => <Text>School menu</Text> };
});
jest.mock('./counselling-api', () => ({
  useCounsellingGuide: () => ({ data: { title: 'Guide', source: '', sections: [] } }),
  useMyCounselling: () => ({ data: { schools: [{ id: 32, name: 'Acceptance High School', learners: [] }], sessions: [] } }),
  useSchoolCounsellingSummary: () => ({ isError: true }),
  useCounsellingActions: () => ({}),
}));

it('lets the teacher record a session under their own menu', async () => {
  mockPortal = 'teacher';
  await render(<LiveCounselling />);
  expect(screen.getByRole('header', { name: 'Counselling' })).toBeTruthy();
  expect(screen.getAllByText('Record Session').length).toBeGreaterThan(0);
  expect(screen.queryByText('School menu')).toBeNull();
});

it('keeps the school’s menu around the page for its leaders', async () => {
  mockPortal = 'school';
  await render(<LiveCounselling />);
  expect(screen.getByText('School menu')).toBeTruthy();
});
