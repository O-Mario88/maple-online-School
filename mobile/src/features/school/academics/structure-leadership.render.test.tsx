import { fireEvent, render, screen } from '@testing-library/react-native';

import * as schoolAdmin from '@/mock/school-admin';

import type { Leadership } from './leadership';
import { StructureLeadership } from './StructureLeadership';
import { StructureDesk } from './StructureViews';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ state: { status: 'signedOut' }, signOut: jest.fn() }),
  useMe: () => ({ isPending: false, data: undefined }),
}));
jest.mock('@/components/shell/LearnerChrome', () => ({ NavDrawer: () => null }));

const sample = schoolAdmin.structureLeadership;

describe('the leadership parts under the Academic Structure', () => {
  it('draws all four under the page, on the sample school’s own figures', async () => {
    await render(<StructureDesk a={schoolAdmin} />);
    expect(screen.getByText('Curriculum Delivery')).toBeTruthy();
    expect(screen.getByText('Academic Intelligence Centre')).toBeTruthy();
    expect(screen.getByText('Co-curricular Programme')).toBeTruthy();
    expect(screen.getByText('Guidance & Counselling')).toBeTruthy();
    // No learner of the sample school has assessed evidence yet: the centre says so and shows no zero.
    expect(screen.getAllByText('Not yet assessed').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Fewer than 5 learners')).toHaveLength(5);
    expect(screen.getByText(/independent Maple learners are never included/)).toBeTruthy();
    expect(screen.getByText('Sarah Nabwire')).toBeTruthy();
  });

  it('opens a stream’s delivery from its form, and the curriculum from a subject’s', async () => {
    await render(<StructureDesk a={schoolAdmin} />);
    await fireEvent.press(screen.getByLabelText('Grade Streams: 14. P4–S6 Streams'));
    await fireEvent.press(screen.getByLabelText('S3 West. Open to change it'));
    await fireEvent.press(screen.getByText('Inspect curriculum delivery'));
    expect(screen.getByText('S3 West · Curriculum Delivery')).toBeTruthy();
    expect(screen.queryByText('Save Stream')).toBeNull();
    await fireEvent.press(screen.getAllByLabelText('Close')[0]);
    expect(screen.queryByText('S3 West · Curriculum Delivery')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Subjects Matrix: 24. Uganda CBC Mapped'));
    await fireEvent.press(screen.getByLabelText('Mathematics (MTC-101). Open to change it'));
    await fireEvent.press(screen.getByText('Open the curriculum'));
    expect(mockPush).toHaveBeenCalledWith('/curriculum');
  });

  it('turns curriculum delivery between classes and subjects, and opens a class', async () => {
    await render(<StructureLeadership data={sample} wide />);
    expect(screen.getByText('Class Teacher')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('By subject'));
    expect(screen.getByText('Practicals')).toBeTruthy();
    expect(screen.queryByText('Class Teacher')).toBeNull();
    await fireEvent.press(screen.getByLabelText('By class'));
    // A long table opens on its first rows.
    expect(screen.getByText('Showing 8 of 28 classes')).toBeTruthy();
    expect(screen.queryByLabelText('Open Biology’s curriculum delivery')).toBeNull();
    await fireEvent.press(screen.getByText('Show all 28 classes'));
    await fireEvent.press(screen.getByLabelText('Open Biology’s curriculum delivery'));
    expect(screen.getByText('Biology · Curriculum Delivery')).toBeTruthy();
    expect(screen.getByText('S3 · Biology · Ms. Nambasa · 4 learners')).toBeTruthy();
    expect(screen.getByText('2 of 3 · 2 lessons held')).toBeTruthy();
  });

  it('hands a class, the programme and the counsellors to the build’s own sheets when it has them', async () => {
    const openClass = jest.fn();
    const manageProgramme = jest.fn();
    const manageCounsellors = jest.fn();
    await render(<StructureLeadership data={sample} actions={{ openClass, manageProgramme, manageCounsellors }} wide />);
    await fireEvent.press(screen.getByText('Show all 28 classes'));
    await fireEvent.press(screen.getByLabelText('Open Biology’s curriculum delivery'));
    expect(openClass).toHaveBeenCalledWith(11);
    expect(screen.queryByText('Biology · Curriculum Delivery')).toBeNull();
    await fireEvent.press(screen.getByText('Manage Programme'));
    expect(manageProgramme).toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Who Counsels'));
    expect(manageCounsellors).toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Open Counselling'));
    expect(mockPush).toHaveBeenCalledWith('/admin/counselling');
  });

  it('leaves out a part the person may not read, and says which could not be loaded', async () => {
    const retry = jest.fn();
    const partly: Leadership = { delivery: sample.delivery, failed: ['the Academic Intelligence Centre'] };
    await render(<StructureLeadership data={partly} actions={{ retry }} wide={false} />);
    expect(screen.getByText('Curriculum Delivery')).toBeTruthy();
    expect(screen.queryByText('Guidance & Counselling')).toBeNull();
    expect(screen.queryByText('Co-curricular Programme')).toBeNull();
    expect(screen.getByText('Could not load the Academic Intelligence Centre.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(retry).toHaveBeenCalled();
  });

  it('shows no figure while the analytics service is not answering', async () => {
    const pending: Leadership = { intelligence: { ...sample.intelligence, analytics_pending: true, average_attendance_pct: undefined, class_subject_breakdown: [] } };
    await render(<StructureLeadership data={pending} wide />);
    expect(screen.getByText(/not answering, so no figure is shown/)).toBeTruthy();
    expect(screen.queryByText('Average mastery')).toBeNull();
    expect(screen.queryByText('Attendance')).toBeNull();
  });

  it('never names a learner: the programme and counselling show counts only', async () => {
    await render(<StructureLeadership data={sample} wide />);
    await fireEvent.press(screen.getByText('Who Counsels'));
    expect(screen.getByText('Who counsels')).toBeTruthy();
    await fireEvent.press(screen.getByText('Manage Programme'));
    expect(screen.getByText('An activity can be')).toBeTruthy();
    // A learner can share a name with a member of staff, who is named as a class teacher or counsellor.
    const staff = new Set(sample.programme.staff.map((x) => x.name));
    const learners = sample.programme.unplaced.filter((l) => !staff.has(l.name));
    expect(learners.length).toBeGreaterThan(30);
    for (const learner of learners) expect(screen.queryByText(learner.name)).toBeNull();
  });
});
