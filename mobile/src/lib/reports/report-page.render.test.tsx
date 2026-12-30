/**
 * A report card's page offers its remark boxes only to whoever the API says may write them: the learner's class teacher
 * theirs, a school leader both, and nobody once the card is published.
 */
import { render, screen } from '@testing-library/react-native';

import ReportScreen from '@/app/(app)/report/[id]';

const report = {
  id: 7, institution: 1, student: 9, student_name: 'Sarah Nabwire', term: 1, term_name: 'Term 3', overall_score: '63.00', overall_grade_letter: 'C',
  promotion_status: null, class_teacher_remarks: 'A good term.', headteacher_remarks: null, is_published: false, published_at: null, generated_at: '2026-12-01T00:00:00Z',
};
const mockReport = jest.fn();
const mockRole = jest.fn();
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ id: '7' }), useRouter: () => ({ back: jest.fn(), push: jest.fn(), canGoBack: () => true }), usePathname: () => '/report/7', Link: 'Link' }));
jest.mock('@/lib/reports/queries', () => ({ useReport: () => ({ data: mockReport(), isPending: false, error: null }), useUpdateReport: () => ({ mutate: jest.fn(), isPending: false, error: null }) }));
jest.mock('@/lib/auth/auth-context', () => ({ ...jest.requireActual('@/lib/auth/auth-context'), useMe: () => ({ data: { memberships: [{ role: mockRole(), status: 'active' }] }, isPending: false }) }));

const open = async (role: string, may: { class_teacher: boolean; head_teacher: boolean }, published = false) => {
  mockRole.mockReturnValue(role);
  mockReport.mockReturnValue({ ...report, is_published: published, may_write: may });
  await render(<ReportScreen />);
};

describe('the report card page', () => {
  it('gives the learner’s class teacher their own box and not the head’s', async () => {
    await open('class_teacher', { class_teacher: true, head_teacher: false });
    expect(screen.getByLabelText('Class teacher')).toBeTruthy();
    expect(screen.queryByLabelText('Head teacher')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Publish to the family' })).toBeNull();
  });

  it('shows another teacher the remarks and no box', async () => {
    await open('class_teacher', { class_teacher: false, head_teacher: false });
    expect(screen.queryByLabelText('Class teacher')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save remarks' })).toBeNull();
    expect(screen.getByText('Class teacher: A good term.')).toBeTruthy();
  });

  it('gives a leader both boxes, and none once the card is published', async () => {
    await open('headteacher', { class_teacher: true, head_teacher: true });
    expect(screen.getByLabelText('Head teacher')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Publish to the family' })).toBeTruthy();
    await screen.unmount();
    await open('headteacher', { class_teacher: false, head_teacher: false }, true);
    expect(screen.queryByRole('button', { name: 'Save remarks' })).toBeNull();
  });

  it('shows a mark entered out of 100 as that, and one entered in two parts by its parts', async () => {
    const mark = { id: 1, class_title: 'Primary 4A', subject_name: 'Mathematics', formative_score: '0.00', summative_score: '88.30', total_score: '88.30', grade_letter: 'A', descriptor: null, teacher_remarks: null, out_of_100: true };
    mockRole.mockReturnValue('parent');
    mockReport.mockReturnValue({ ...report, is_published: true, may_write: { class_teacher: false, head_teacher: false }, subjects: [mark, { ...mark, id: 2, subject_name: 'English', formative_score: '17.00', summative_score: '60.00', total_score: '77.00', out_of_100: false }] });
    await render(<ReportScreen />);
    expect(screen.getByText('Mathematics')).toBeTruthy();
    expect(screen.getByText('88.3 out of 100')).toBeTruthy();
    expect(screen.getByText('17/20 + 60/80')).toBeTruthy();
    expect(screen.queryByText(/88\.3\/80/)).toBeNull();
  });
});
