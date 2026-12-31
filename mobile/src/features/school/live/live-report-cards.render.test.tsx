/** The live Report Cards page: who a published row lets correct the card, and a phone reaching an earlier year's term. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { components } from '@/lib/api/schema';

import { LiveSchoolReportCards } from './LiveSchoolReportCards';

type Page = components['schemas']['SchoolReportCardsPage'];

const learner = { id: 5, name: 'Liam Okello', admission: 'AHS-001', mark: 95, grade: 'A*', status: 'submitted' as const, comment: '', moderated: false, published: true, proposed: null };
const term = (id: number, name: string, year: number) => ({ id, name, year, start: `${year}-02-01`, end: `${year}-05-01`, active: id === 12 });
const mockPage: { data: Page } = {
  data: {
    terms: [term(12, 'Term 1', 2028), term(11, 'Term 1', 2027)],
    term: term(12, 'Term 1', 2028),
    classes: [{ id: 112, name: 'Mathematics', grade: 'S1', section: 'Secondary' }],
    class: { id: 112, name: 'Mathematics', grade: 'S1', section: 'Secondary' },
    subjects: [{ id: 2, name: 'Mathematics' }],
    subject: { id: 2, name: 'Mathematics' },
    learners: [learner],
    counts: { learners: 1, subjects: 1, submitted: 1, pending: 0, needs_review: 0, published: 1, signed: 1 },
    can_mark: true,
    can_correct: true,
    signoffs: [],
    activity: [],
  },
};
const mockAsked = jest.fn();
let mockWide = true;

jest.mock('@/components/ui', () => ({ ...jest.requireActual('@/components/ui'), useShell: () => ({ wide: mockWide }) }));
jest.mock('@/features/school/kit/AdminKit', () => {
  const { View } = jest.requireActual('react-native');
  const Frame = ({ children }: { children: React.ReactNode }) => <View>{children}</View>;
  return { ...jest.requireActual('@/features/school/kit/AdminKit'), AdminDesk: Frame, AdminPhone: Frame };
});
jest.mock('@/features/school/report-cards/report-cards-api', () => ({
  ...jest.requireActual('@/features/school/report-cards/report-cards-api'),
  useReportCardsPage: (_school: number, query: unknown) => {
    mockAsked(query);
    return mockPage;
  },
  useReportCard: () => ({ data: undefined }),
  useReportCardsActions: () => ({ previewCorrection: jest.fn(async () => ({})), correct: jest.fn() }),
}));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { id: 1, full_name: 'Hope Achieng', memberships: [{ institution: { id: 32, name: 'Acceptance High School' }, role: 'headteacher', status: 'active' }] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ useUnreadCount: () => ({ data: 0 }) }));
jest.mock('@/lib/school/cocurricular-queries', () => ({ useUnrecorded: () => ({ data: undefined }) }));
jest.mock('@/lib/school/admin-me', () => ({ adminMe: () => ({ name: 'Hope', role: 'Headteacher', initial: 'H', notifications: 0 }) }));
jest.mock('@/lib/roles', () => ({ ...jest.requireActual('@/lib/roles'), leaderSchools: () => [{ id: 32, name: 'Acceptance High School' }], coCurricularSchools: () => [] }));

describe('the live report cards page', () => {
  beforeEach(() => {
    mockWide = true;
    mockPage.data = { ...mockPage.data, can_correct: true };
    mockAsked.mockClear();
  });
  afterEach(async () => {
    await screen.unmount();
  });

  it('opens the correction of a published card for the head teacher', async () => {
    await render(<LiveSchoolReportCards />);
    await fireEvent.press(screen.getByRole('button', { name: 'Options for row 1' }));
    expect(screen.getByRole('button', { name: 'Publish the corrected card' })).toBeTruthy();
  });

  it('tells anyone else the published marks are locked', async () => {
    mockPage.data = { ...mockPage.data, can_correct: false };
    await render(<LiveSchoolReportCards />);
    await fireEvent.press(screen.getByRole('button', { name: 'Options for row 1' }));
    expect(screen.getByText(/so the marks are locked/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Publish the corrected card' })).toBeNull();
  });

  it('reaches an earlier year’s term on a phone, which has no year box', async () => {
    mockWide = false;
    await render(<LiveSchoolReportCards />);
    await fireEvent.press(screen.getByText('Term 1, 2028'));
    expect(mockAsked).toHaveBeenLastCalledWith({ term: 11 });
  });
});
