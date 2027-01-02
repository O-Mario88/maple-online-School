import { fireEvent, render, screen } from '@testing-library/react-native';

import * as schoolAdmin from '@/mock/school-admin';

import { applySample, withTemplate } from './sample';
import type { StructureLive } from './structure';
import { StructureBody, StructureDesk } from './StructureViews';
import type { YearMove } from './year-move';

jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useAuth: () => ({ state: { status: 'signedOut' }, signOut: jest.fn() }),
  useMe: () => ({ isPending: false, data: undefined }),
}));
jest.mock('@/components/shell/LearnerChrome', () => ({ NavDrawer: () => null }));

const sample = schoolAdmin.structure;
const draw = () => render(<StructureDesk a={schoolAdmin} />);

describe('the school’s Academic Structure page', () => {
  it('opens on the design: seven tiles, the O-Level matrix and the side cards', async () => {
    await draw();
    expect(screen.getByText('Academics')).toBeTruthy();
    expect(screen.getByText('Uganda CBC Mapped')).toBeTruthy();
    expect(screen.getByText('Subjects & Grade Stream Matrix')).toBeTruthy();
    expect(screen.getByText('Mathematics (MTC-101)')).toBeTruthy();
    expect(screen.getByText('Agriculture (AGR-304)')).toBeTruthy();
    expect(screen.queryByText('Kiswahili (KIS-501)')).toBeNull();
    expect(screen.getByText('Academic Calendar & Term Health')).toBeTruthy();
    expect(screen.getByText('S3 East (19/20)')).toBeTruthy();
    expect(screen.getByText('O-Level CBC & RACE Scale')).toBeTruthy();
    expect(screen.getByText('Kampala Hill School · Main Campus')).toBeTruthy();
  });

  it('turns the matrix’s page and searches it', async () => {
    await draw();
    await fireEvent.press(screen.getByLabelText('Page 2'));
    expect(screen.getByText('Kiswahili (KIS-501)')).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('Search'), 'phy');
    expect(screen.getByText('Physics (PHY-202)')).toBeTruthy();
    expect(screen.queryByText('Kiswahili (KIS-501)')).toBeNull();
  });

  it('follows the level chosen, in the matrix and in the grading card', async () => {
    await draw();
    await fireEvent.press(screen.getByText('Primary (P4–P7)'));
    expect(screen.getByText('Primary Achievement Scale')).toBeTruthy();
    expect(screen.getByText('P4')).toBeTruthy();
    expect(screen.queryByText('Physics (PHY-202)')).toBeNull();
  });

  it('opens a tab from its tile', async () => {
    await draw();
    await fireEvent.press(screen.getByText('P4–S6 Streams'));
    expect(screen.getAllByText('Grade Streams').length).toBeGreaterThan(1);
    expect(screen.getByText('S5 PCM')).toBeTruthy();
    await fireEvent.press(screen.getByText('Main & Annex · Active'));
    expect(screen.getByText('Annex Campus')).toBeTruthy();
    expect(screen.getByText('Terms / Semesters of 2026')).toBeTruthy();
  });

  it('adds a campus from Add Academic Unit', async () => {
    await draw();
    await fireEvent.press(screen.getByText('Add Academic Unit'));
    await fireEvent.press(screen.getByText('Campus'));
    await fireEvent.changeText(screen.getByLabelText('Campus name'), 'Hill View Campus');
    await fireEvent.press(screen.getByRole('button', { name: 'Add Campus' }));
    expect(await screen.findByText('Main + 2 more · Active')).toBeTruthy();
  });

  it('refuses a year whose last day is not after its first', async () => {
    await draw();
    await fireEvent.press(screen.getByText('Add Academic Unit'));
    await fireEvent.press(screen.getByText('Academic Year'));
    await fireEvent.changeText(screen.getByLabelText('Academic year'), '2028');
    await fireEvent.changeText(screen.getByLabelText('First day'), '2028-12-01');
    await fireEvent.changeText(screen.getByLabelText('Last day'), '2028-02-01');
    await fireEvent.press(screen.getByRole('button', { name: 'Add Academic Year' }));
    expect(screen.getByText('The last day comes after the first day.')).toBeTruthy();
  });

  it('shows another year, which has no terms yet', async () => {
    await draw();
    await fireEvent.press(screen.getByText('Academic Year: 2026'));
    expect(screen.getByText('Academic Year: 2025')).toBeTruthy();
    expect(screen.getByText('None running')).toBeTruthy();
  });
  it('imports Maple’s template from Add Academic Unit, for the level that lacks a rubric', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Add Academic Unit' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Import from Template/ }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Competencies' }));
    expect(await screen.findByText('Maple A-Level Competency Rubric')).toBeTruthy();
  });

  it('opens a stream’s class roster from its form', async () => {
    await draw();
    await fireEvent.press(screen.getByRole('tab', { name: 'Grade Streams' }));
    await fireEvent.press(screen.getByRole('button', { name: /^S3 West/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Open class roster' }));
    expect(await screen.findByText('10 learners')).toBeTruthy();
    expect(screen.getAllByTestId('roster-name')).toHaveLength(10);
  });
});

describe('the sample’s answers to the forms', () => {
  it('keeps one main campus and one scale in use for a level', () => {
    const two = applySample(sample, 'campus', 0, { name: 'Hill View Campus', is_main: true });
    expect(two.campuses.filter((c) => c.is_main).map((c) => c.name)).toEqual(['Hill View Campus']);
    const oLevel = sample.levels.find((l) => l.label === 'O-Level')!;
    const scaled = applySample(sample, 'scale', 0, { name: 'New Scale', level_id: oLevel.id, is_active: true, bands: [] });
    expect(scaled.scales.filter((x) => x.level_id === oLevel.id && x.is_active).map((x) => x.name)).toEqual(['New Scale']);
  });

  it('changes an elective’s place but never a compulsory subject’s', () => {
    const maths = sample.subjects.find((x) => x.code === 'MTC-101')!;
    const s1 = maths.cells.find((c) => c.class_level === 'S1')!;
    const after = applySample(sample, 'subject', maths.id, { classes: [{ class_level_id: s1.class_level_id, status: 'none', periods: 7 }] });
    const cell = after.subjects.find((x) => x.id === maths.id)!.cells.find((c) => c.class_level_id === s1.class_level_id)!;
    expect(cell.status).toBe('core');
    expect(cell.periods).toBe(7);
  });

  it('imports the template only where a level lacks a scale in use or a rubric, and only once', () => {
    const aLevel = sample.levels.find((l) => l.label === 'A-Level')!;
    const first = withTemplate(sample);
    expect(first.added).toEqual({ scales: 0, frameworks: 1 });
    expect(first.s.frameworks.find((f) => f.level_id === aLevel.id)).toMatchObject({ name: 'Maple A-Level Competency Rubric', source: 'maple', is_active: true });
    expect(withTemplate(first.s).added).toEqual({ scales: 0, frameworks: 0 });
    const bare = withTemplate({ ...sample, scales: [], frameworks: [] });
    expect(bare.added).toEqual({ scales: sample.levels.length, frameworks: sample.levels.length });
    expect(bare.s.scales.every((x) => x.is_active && x.bands.length === 4)).toBe(true);
  });
});

it('opens the Headteacher’s decision for the notice that asks for it, until they close it', async () => {
  const learner = { id: 1, name: 'Liam Okello', class: 'S2', average: 78, stream_id: 21, suggested: 'promote', recommended: 'promote', reason: '', decided: '', condition: '', due_on: null } as const;
  const yearMove: YearMove = { year_id: 4, year: '2026', next_year: '2027', levels: [{ id: 12, name: 'S2', next: 'S3', streams: [{ id: 21, name: 'S3 East' }], learners: [learner], reviews: [] }] };
  const onDecided = jest.fn();
  const body = (deciding: boolean) => <StructureBody me={{ name: 'Hope', role: 'Headteacher' } as never} s={sample} live={{ yearMove } as unknown as StructureLive} phone deciding={deciding} onDecided={onDecided} />;
  await render(body(true));
  expect(screen.getByText('Approve and tell families')).toBeTruthy();
  await fireEvent.press(screen.getAllByLabelText('Close')[0]);
  expect(onDecided).toHaveBeenCalled();
  await screen.rerender(body(false));
  expect(screen.queryByText('Approve and tell families')).toBeNull();
});
