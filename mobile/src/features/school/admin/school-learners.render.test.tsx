/**
 * Learners in your school, on Rosters (audit J01e, J01g): the school sees who is in no class and who can't sign in, puts
 * a learner in a class with its subject classes, and makes the badge they sign in with.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { badgeSheetHtml } from '@/lib/school/badge-sheet';
import { joined, type LearnersDesk, type SchoolLearner, type SchoolLearners } from '@/lib/school/learners';

import { SchoolLearnersCard } from './SchoolLearners';

// The menu measures where it opens, which a test has no screen for: its choices are drawn as they are.
jest.mock('@/features/command/users-growth/PickMenu', () => {
  const { Pressable: MockPress, Text: MockText } = jest.requireActual('react-native');
  return {
    PickMenu: ({ label, picks, onPick }: { label: string; picks: { key: string; label: string }[]; onPick: (k: string) => void }) => (
      <>
        <MockText>{label}</MockText>
        {picks.map((p) => (
          <MockPress key={p.key} accessibilityRole="button" accessibilityLabel={`${label} › ${p.label}`} onPress={() => onPick(p.key)} />
        ))}
      </>
    ),
  };
});
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: (to: string) => mockPush(to) } }));

const learner = (id: number, name: string, over: Partial<SchoolLearner> = {}): SchoolLearner => ({
  id, name, admission: `AHS-00${id}`, class_id: 111, class: 'S1', subject_classes: [112], parents: [], badge: true, active: true, departure: null, ...over,
});
const PAGE: SchoolLearners = {
  counts: { learners: 5, no_class: 1, no_badge: 2 },
  streams: [
    { id: 111, name: 'S1', teacher: 'Tessa Nakimuli', capacity: 40, enrolled: 3, subject_classes: [{ id: 112, name: 'Mathematics S1', teacher: 'Tessa Nakimuli', core: true }, { id: 113, name: 'Art S1', teacher: 'Timothy Ssali', core: false }] },
    { id: 120, name: 'S2', teacher: '', capacity: null, enrolled: 1, subject_classes: [] },
  ],
  learners: [learner(1, 'Liam Okello', { parents: [{ link_id: 1, name: 'Paula Okello', relationship: 'mother', linked_at: '2026-12-26T08:00:00Z' }] }), learner(4, 'Moses Kato', { class_id: null, class: '', subject_classes: [], badge: false })],
  count: 5, page: 1, page_size: 2,
};
const BADGE = { learner_id: 4, name: 'Moses Kato', class: '', badge: 'ABCDEFGHJK23', pin: '4071' };
const LEFT = { kind: 'transfer', new_school: 'Gulu High School', last_day: '2026-12-31', class: 'S1', ended: true } as const;
const print = jest.fn();
const desk = (over: Partial<LearnersDesk> = {}): LearnersDesk => ({
  page: PAGE, failed: false, retry: jest.fn(), more: jest.fn(), view: { q: '', cls: '', status: 'active' }, setView: jest.fn(),
  putInClass: jest.fn().mockResolvedValue(null), makeBadge: jest.fn().mockResolvedValue(BADGE), takeBadge: jest.fn().mockResolvedValue(null),
  makeBadges: jest.fn().mockResolvedValue({ badges: [BADGE], problem: null }),
  invite: jest.fn().mockResolvedValue({ needs_parent: true }), endLink: jest.fn().mockResolvedValue(null), leave: jest.fn().mockResolvedValue(LEFT), keep: jest.fn().mockResolvedValue(null), letter: jest.fn().mockResolvedValue(null),
  plans: { load: jest.fn().mockResolvedValue('Not read'), setPhone: jest.fn(), ask: jest.fn() }, ...over,
});
const draw = (d: LearnersDesk, phone = false) => render(<SchoolLearnersCard desk={d} print={print} phone={phone} />);
const press = (name: string) => act(async () => fireEvent.press(screen.getByRole('button', { name })));

beforeEach(() => jest.clearAllMocks());

it('says who is in no class and who has no badge, and narrows the list', async () => {
  const d = desk();
  await draw(d);
  expect(screen.getByText('5 learners · 1 not in a class yet · 2 have no sign-in badge')).toBeTruthy();
  expect(screen.getByText('No class yet')).toBeTruthy();
  expect(screen.getByText('Paula Okello')).toBeTruthy();
  expect(screen.getByText('None linked')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Name or admission number'), 'moses');
  await press('Class: All classes › No class yet');
  await press('Status: Active › Left the school');
  await press('Show more');
  expect(d.setView).toHaveBeenCalledWith({ q: 'moses' });
  expect(d.setView).toHaveBeenCalledWith({ cls: 'none' });
  expect(d.setView).toHaveBeenCalledWith({ status: 'left' });
  expect(d.more).toHaveBeenCalled();
});

it('puts a learner in a class with the subjects every learner of it takes, and any other ticked', async () => {
  const d = desk();
  await draw(d);
  await press('Options for Moses Kato › Put in a class');
  await press('Put in class');
  expect(screen.getByText('Choose the class.')).toBeTruthy();
  await press('Class: none chosen');
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'S1' })));
  expect(screen.getByText('3 of 40 places taken. Class teacher: Tessa Nakimuli')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: 'Art S1' })));
  await press('Put in class');
  expect(d.putInClass).toHaveBeenCalledWith(4, 111, [112, 113]);
  expect(mockToast).toHaveBeenCalledWith('Moses Kato is in S1.');
});

it('keeps the box open with the reason when the class is full', async () => {
  await draw(desk({ putInClass: jest.fn().mockResolvedValue('S1 is full: all 40 places are taken.') }));
  await press('Options for Liam Okello › Put in a class');
  await press('Put in class');
  expect(screen.getByText('S1 is full: all 40 places are taken.')).toBeTruthy();
});

it('sends a school with no classes to where it adds them', async () => {
  await draw(desk({ page: { ...PAGE, streams: [] } }));
  await press('Options for Moses Kato › Put in a class');
  await press('Open Academic Structure');
  expect(mockPush).toHaveBeenCalledWith('/admin/academics');
});

it('makes a badge, shows its code and PIN once, prints it and takes it away', async () => {
  const d = desk();
  await draw(d);
  await press('Options for Moses Kato › Sign-in badge');
  await press('Make a badge');
  expect(screen.getByText('ABCD EFGH JK23')).toBeTruthy();
  expect(screen.getByText('4071')).toBeTruthy();
  await press('Print this badge');
  expect(print).toHaveBeenCalledWith([BADGE]);
  await press('Take the badge away');
  expect(d.takeBadge).toHaveBeenCalledWith(4);
  expect(mockToast).toHaveBeenCalledWith('Moses Kato’s badge no longer signs them in.');
});

it('never makes a new badge over one in use without being asked', async () => {
  const d = desk();
  await draw(d);
  await press('Options for Liam Okello › Sign-in badge');
  expect(screen.getByText(/the old badge stops working/)).toBeTruthy();
  expect(d.makeBadge).not.toHaveBeenCalled();
  await press('Make a new badge');
  expect(d.makeBadge).toHaveBeenCalled();
});

it('prints what was made even when making the rest failed', async () => {
  await draw(desk({ makeBadges: jest.fn().mockResolvedValue({ badges: [BADGE], problem: 'That didn’t go through. Please try again.' }) }));
  await press('Print badges');
  await press('Make and print badges');
  expect(print).toHaveBeenCalledWith([BADGE]);
  expect(screen.getByText('That didn’t go through. Please try again.')).toBeTruthy();
  await press('Print the sheet again');
  expect(print).toHaveBeenCalledTimes(2);
});

it('draws the phone list with the class under the name', async () => {
  await draw(desk(), true);
  expect(screen.getByText('5 learners · 1 not in a class yet')).toBeTruthy();
  expect(screen.getByText('AHS-001 · S1')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Badges' })).toBeTruthy();
});

it('joins the pages loaded and writes a sheet that can carry no markup from a name', () => {
  const next = { ...PAGE, page: 2, learners: [learner(5, 'Ruth Apio')] };
  expect(joined([PAGE, next])?.learners.map((l) => l.id)).toEqual([1, 4, 5]);
  const html = badgeSheetHtml([{ ...BADGE, name: '<b>Moses</b>' }], { school: 'Acceptance High School', origin: 'https://maple.example' });
  expect(html).toContain('&lt;b&gt;Moses&lt;/b&gt;');
  expect(html).toContain('maple.example/qr-login');
  expect(html).toContain('PIN 4071');
});

it('ends a parent’s link only with a reason, and offers it only where a parent is linked', async () => {
  const d = desk();
  await draw(d);
  expect(screen.queryByRole('button', { name: 'Options for Moses Kato › End a parent’s link' })).toBeNull();
  await press('Options for Liam Okello › End a parent’s link');
  expect(screen.getByText('Mother · linked 26 Dec 2026')).toBeTruthy();
  await press('End the link');
  expect(screen.getByText('Say why the link is ending.')).toBeTruthy();
  expect(d.endLink).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Reason'), ' The guardian changed. ');
  await press('End the link');
  expect(d.endLink).toHaveBeenCalledWith(1, 'The guardian changed.');
  expect(mockToast).toHaveBeenCalledWith('Paula Okello is no longer linked to Liam Okello.');
});

it('ends a learner’s place on the day chosen, and saves the letter', async () => {
  jest.useFakeTimers({ now: new Date('2026-12-31T09:00:00Z'), doNotFake: ['setTimeout', 'setImmediate', 'queueMicrotask', 'nextTick'] });
  const d = desk();
  await draw(d);
  await press('Options for Liam Okello › Transfer or withdraw');
  await fireEvent.changeText(screen.getByLabelText('New school (optional)'), 'Gulu High School');
  await press('Last day at the school: Thu 31 Dec 2026');
  await press('The month after');
  await press('Fri 8 Jan 2027');
  await press('End Liam’s place at the school');
  expect(screen.getByText('Say why Liam is leaving.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Reason'), 'The family is moving to Gulu.');
  await press('End Liam’s place at the school');
  expect(d.leave).toHaveBeenCalledWith(1, { kind: 'transfer', newSchool: 'Gulu High School', lastDay: '2027-01-08', reason: 'The family is moving to Gulu.' });
  expect(d.letter).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  expect(mockToast).toHaveBeenCalledWith('Liam Okello’s place at the school has ended.');
  jest.useRealTimers();
});

it('says when a learner left, saves the letter again and takes them back', async () => {
  const d = desk({ page: { ...PAGE, learners: [learner(5, 'Ruth Apio', { active: false, class: '', class_id: null, departure: LEFT }), learner(6, 'Joan Old', { active: false })] } });
  await draw(d);
  expect(screen.queryByText('Options for Joan Old')).toBeNull();
  expect(screen.getByText('S1')).toBeTruthy();
  expect(screen.queryByText('No class yet')).toBeNull();
  await press('Options for Ruth Apio › Transfer or withdraw');
  expect(screen.getByText(/last day was 31 Dec 2026. They moved to Gulu High School/)).toBeTruthy();
  await press('Save the letter');
  expect(d.letter).toHaveBeenCalled();
  await press('Take Ruth back');
  expect(d.keep).toHaveBeenCalledWith(5);
});

it('invites a learner who already has an account, and says a parent has to agree', async () => {
  const d = desk();
  await draw(d);
  await press('Invite a learner');
  await press('Send invitation');
  expect(screen.getByText('Write the learner’s email.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Learner’s email'), ' noah@example.com ');
  await press('Send invitation');
  expect(screen.getByText('Choose the class they would join.')).toBeTruthy();
  await press('Class they would join: none chosen');
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'S1' })));
  await fireEvent.changeText(screen.getByLabelText('Message (optional)'), 'Join us.');
  await press('Send invitation');
  expect(d.invite).toHaveBeenCalledWith({ email: 'noah@example.com', stream: 111, message: 'Join us.' });
  expect(mockToast).toHaveBeenCalledWith('Invitation sent. They join when they and their parent have both agreed.');
});

it('keeps the invitation open with the reason when it can’t be sent', async () => {
  await draw(desk({ invite: jest.fn().mockResolvedValue('Noah Kizza is already at your school.') }));
  await press('Invite a learner');
  await fireEvent.changeText(screen.getByLabelText('Learner’s email'), 'noah@example.com');
  await press('Class they would join: none chosen');
  await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'S1' })));
  await press('Send invitation');
  expect(screen.getByText('Noah Kizza is already at your school.')).toBeTruthy();
});
