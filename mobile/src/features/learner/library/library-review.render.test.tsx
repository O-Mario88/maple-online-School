/**
 * The staff tools that used to sit under the Library's shelves (the review queue, adding and revising
 * items, class reading) have their own page, since the Library itself is the design everyone sees.
 */
import { render, screen } from '@testing-library/react-native';

let mockRole = 'teacher';
let mockMemberships: { institution: number; institution_name: string; role: string; status: string }[] = [];

jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ data: { id: 1, role: mockRole, full_name: 'Sarah N.', memberships: mockMemberships, children: [] }, isPending: false, error: null }),
}));
jest.mock('@/features/learner/library/LibraryStaff', () => ({
  LibraryStaff: () => {
    const { Text: T } = jest.requireActual('react-native');
    return <T>For Teachers</T>;
  },
}));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import LibraryReviewScreen from '@/app/(app)/library-review';

describe('the Library review page', () => {
  it("holds a teacher's library tools", async () => {
    mockRole = 'teacher';
    await render(<LibraryReviewScreen />);
    expect(screen.getByText('Library review')).toBeTruthy();
    expect(screen.getByText('For Teachers')).toBeTruthy();
  });

  it("holds a school's staff tools for its staff", async () => {
    mockRole = 'student';
    mockMemberships = [{ institution: 1, institution_name: 'Kampala Hill School', role: 'dos', status: 'active' }];
    await render(<LibraryReviewScreen />);
    expect(screen.getByText('For Teachers')).toBeTruthy();
    mockMemberships = [];
  });

  it('tells a learner the page is for staff', async () => {
    mockRole = 'student';
    await render(<LibraryReviewScreen />);
    expect(screen.queryByText('For Teachers')).toBeNull();
    expect(screen.getByText(/for teachers and school staff/)).toBeTruthy();
  });
});
