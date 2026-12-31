/** The calendar's live class boxes and its schedule form, as a teacher uses them. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { AddEventSheet } from './AddEventSheet';
import type { TeacherCalendarData } from './calendar-data';
import { LiveClassBox } from './LiveClassBox';

const HOUR = 3_600_000;
const live = { session: 7, title: 'Audit live: percentages', className: 'S1 Mathematics', learners: 3 };
const busy = () => Object.assign(new Error('2 of the 3 learners have Biology at 10:00 AM that day. Choose another time, or move it anyway.'), { code: 'learners_busy' });
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const write = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);

const box = (more: object = {}) => {
  const actions = { open: jest.fn(), move: jest.fn().mockResolvedValue(undefined), cancel: jest.fn().mockResolvedValue(undefined) };
  const onClose = jest.fn();
  const props = { live, startsAt: new Date(Date.now() + 48 * HOUR).toISOString(), minutes: 60, onClose, actions: { ...actions, ...more } };
  return { props, actions, onClose };
};

test('a planned class can be opened, moved and cancelled; one that is over can only be opened', async () => {
  const { props, actions } = box();
  await render(<LiveClassBox {...props} />);
  expect(screen.getByText('S1 Mathematics · 3 learners')).toBeTruthy();
  expect(screen.getByText('Planned')).toBeTruthy();
  await press('Open the class');
  expect(actions.open).toHaveBeenCalledWith(7);
  await screen.unmount();
  await render(<LiveClassBox {...props} startsAt={new Date(Date.now() - 5 * HOUR).toISOString()} />);
  expect(screen.getByText('Over')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Cancel this class' })).toBeNull();
});

test('a time some learners don’t have free is said, and can be kept', async () => {
  const move = jest.fn().mockRejectedValueOnce(busy()).mockResolvedValue(undefined);
  const { props, onClose } = box({ move });
  await render(<LiveClassBox {...props} startsAt={new Date(Date.now() + 48 * HOUR).toISOString().slice(0, 11) + '13:00:00.000Z'} />);
  await press('Move to another time');
  await fireEvent.press(screen.getByRole('button', { name: /^New time/ }));
  await fireEvent.press(screen.getByRole('radio', { name: '10:00 to 11:00 AM' }));
  await press('Move class and tell 3 learners');
  expect(move).not.toHaveBeenCalled();
  await write('Why (learners see this)', 'The school meeting is on Thursday.');
  await press('Move class and tell 3 learners');
  await waitFor(() => expect(screen.getByText(/2 of the 3 learners have Biology/)).toBeTruthy());
  await press('Move it anyway and tell 3 learners');
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(move).toHaveBeenLastCalledWith(live, expect.objectContaining({ reason: 'The school meeting is on Thursday.', anyway: true }));
});

test('cancelling asks why, and says who is told', async () => {
  const { props, actions, onClose } = box();
  await render(<LiveClassBox {...props} />);
  await press('Cancel this class');
  expect(screen.getByText(/Nobody is marked absent/)).toBeTruthy();
  await write('Why (learners see this)', 'I am unwell.');
  await press('Cancel class and tell 3 learners');
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(actions.cancel).toHaveBeenCalledWith(live, 'I am unwell.');
});

const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const data = (classes: TeacherCalendarData['classes']): TeacherCalendarData => ({
  weekStartISO: '2099-01-05',
  todayISO: '2099-01-05',
  earliestSlot: { day: 0, hour: 9.5 },
  monthLabel: '',
  weekRangeLabel: '',
  days: names.map((short, index) => ({ index, iso: `2099-01-0${index + 5}`, short, num: String(index + 5), label: `${index + 5} Jan`, today: index === 0 })),
  settings: { availableNow: false, timezone: '', sessionMinutes: 15, dailyHours: '', bufferMinutes: 5 },
  events: [],
  upcoming: [],
  meetingLinks: [],
  recurringRules: [],
  classes,
});
const form = (classes: TeacherCalendarData['classes'], onSubmit: jest.Mock) => <AddEventSheet visible data={data(classes)} initialDay={0} initialWeekly={false} onClose={jest.fn()} onSubmit={onSubmit} learners={[]} />;

test('a live class is planned for the class chosen, at a time still to come', async () => {
  const onSubmit = jest.fn().mockRejectedValueOnce(busy()).mockResolvedValue(undefined);
  await render(form([{ id: 4, name: 'S1 Mathematics', learners: 3 }], onSubmit));
  expect(screen.getByLabelText('Title').props.value).toBe('');
  await write('Title', 'Percentages');
  await press('Add to Calendar');
  expect(screen.getByText('Choose the class it is for.')).toBeTruthy();
  await press('S1 Mathematics');
  expect(screen.getByText('3 learners, who are told and see it in Live Classes.')).toBeTruthy();
  expect(screen.queryByText('Repeat every week')).toBeNull();
  await write('Meeting link', 'https://teams.microsoft.com/l/x');
  await press('Add to Calendar');
  await waitFor(() => expect(screen.getByText(/or plan it anyway/)).toBeTruthy());
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: 'Percentages', dayIndex: 0, startHour: 10, liveClass: { id: 4, anyway: false } }));
  await press('Plan it anyway');
  expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ liveClass: { id: 4, anyway: true } }));
});

test('a teacher with no class keeps the form as it was', async () => {
  const onSubmit = jest.fn().mockResolvedValue(undefined);
  await render(form([], onSubmit));
  expect(screen.queryByText('Which class')).toBeNull();
  await write('Title', 'My own revision');
  await press('Add to Calendar');
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: 'My own revision', liveClass: undefined })));
});
