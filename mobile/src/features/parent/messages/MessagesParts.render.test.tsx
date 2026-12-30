import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import type { BookingConfig, ChatMessage, MeetingItem, Thread } from '@/features/portal/portalTypes';

import { BookingCard, ChatPane, MeetingsCard, rescheduleSlots } from './MessagesParts';

const week = (range: string, date: string, year: number) => ({
  range,
  days: ['Mon', 'Tue', 'Wed'].map((dow, i) => ({ dow, date: `${Number(date.split(' ')[0]) + i} ${date.split(' ')[1]}`, year, slots: ['3:00 PM'] })),
});
const weeks = [week('Dec 28 – Jan 1, 2027', '28 Dec', 2026), week('Jan 4 – Jan 8, 2027', '4 Jan', 2027)];
const booking = (teacher: string): BookingConfig => ({
  teacher, types: ['Progress Review'], range: weeks[0].range, days: weeks[0].days, weeks, modes: [{ key: 'video', label: 'Video Call', icon: 'video' }],
});
const meeting = (status: string): MeetingItem =>
  ({ id: 7, teacher: 'Mr. Otim', subject: 'Maple', child: 'Mary Atim', when: 'Tue, 29 Dec 2026 • 3:00 PM', status, avatar: undefined }) as unknown as MeetingItem;

describe('asking a teacher for a meeting', () => {
  it('sends the chosen day with its own year', async () => {
    const onBook = jest.fn();
    await render(<BookingCard b={booking('Mr. Otim')} onBook={onBook} />);
    await fireEvent.press(screen.getByText('Book Meeting'));
    expect(onBook).toHaveBeenLastCalledWith(expect.objectContaining({ teacher: 'Mr. Otim', when: 'Tue, 29 Dec 2026 • 3:00 PM' }));
    await fireEvent.press(screen.getByLabelText('Next week'));
    await fireEvent.press(screen.getByText('Book Meeting'));
    expect(onBook).toHaveBeenLastCalledWith(expect.objectContaining({ when: 'Mon, 4 Jan 2027 • 3:00 PM' }));
  });

  it('waits until the family has a teacher', async () => {
    const onBook = jest.fn();
    await render(<BookingCard b={booking('')} onBook={onBook} />);
    await fireEvent.press(screen.getByText('Book Meeting'));
    expect(onBook).not.toHaveBeenCalled();
    expect(screen.getByText(/teachers appear here/)).toBeTruthy();
    expect(screen.queryByText(/Sarah/)).toBeNull();
  });

  it('says a meeting is only requested until the teacher agrees, and moves it to a real date', async () => {
    const onReschedule = jest.fn();
    await render(<MeetingsCard meetings={[meeting('Requested')]} slots={rescheduleSlots(booking('Mr. Otim'))} onReschedule={onReschedule} />);
    await fireEvent.press(screen.getByText('Join Meeting'));
    expect(screen.getByText(/hasn’t agreed to this time yet/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Reschedule'));
    await fireEvent.press(screen.getByText('Wed, 30 Dec 2026 • 3:00 PM'));
    expect(onReschedule).toHaveBeenCalledWith(7, 'Wed, 30 Dec 2026 • 3:00 PM');
  });
});

// Acceptance audit A102: the page attached a made-up "Parent_Note_Attachment.pdf", and the message went without it.
describe('a file sent with a message', () => {
  const teacher: Thread = { id: 'dm-1', kind: 'teacher', name: 'Ms. Akello', preview: '', previewLong: '', time: '', unread: 0, online: false };
  const letter = { uri: 'file:///letter.pdf', name: 'Clinic letter.pdf', type: 'application/pdf', size: 240_000 };
  const pane = (onSend: jest.Mock, onPickFile: jest.Mock, chat: readonly ChatMessage[] = []) =>
    render(<ChatPane t={teacher} chat={chat} onSend={onSend} onPickFile={onPickFile} />);

  it('is the one the parent chose, and nothing is attached when they change their mind', async () => {
    const onSend = jest.fn().mockResolvedValue(true);
    const onPickFile = jest.fn().mockResolvedValueOnce(null).mockResolvedValue(letter);
    await pane(onSend, onPickFile);
    await fireEvent.press(screen.getByLabelText('Attach a file'));
    expect(screen.queryByText(/^Attached/)).toBeNull();
    await fireEvent.press(screen.getByLabelText('Attach a file'));
    expect(await screen.findByText('Attached: Clinic letter.pdf (240 KB)')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Message Ms. Akello'), 'From the clinic');
    await fireEvent.press(screen.getByLabelText('Send message'));
    expect(onSend).toHaveBeenCalledWith('From the clinic', letter);
    expect(screen.queryByText(/^Attached/)).toBeNull();
    expect(screen.getByLabelText('Message Ms. Akello').props.value).toBe('');
  });

  it('stays in the box with the words when it could not be sent, and goes once however often Send is pressed', async () => {
    let answer: (went: boolean) => void = () => undefined;
    const onSend = jest.fn().mockImplementation(() => new Promise<boolean>((r) => (answer = r)));
    await pane(onSend, jest.fn().mockResolvedValue(letter));
    await fireEvent.press(screen.getByLabelText('Attach a file'));
    await fireEvent.changeText(screen.getByLabelText('Message Ms. Akello'), 'From the clinic');
    await fireEvent.press(screen.getByLabelText('Send message'));
    await fireEvent.press(screen.getByLabelText('Send message'));
    expect(onSend).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer(false);
    });
    expect(screen.getByText(/^Attached: Clinic letter.pdf/)).toBeTruthy();
    expect(screen.getByLabelText('Message Ms. Akello').props.value).toBe('From the clinic');
  });

  it('opens from the conversation', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await pane(jest.fn(), jest.fn(), [{ id: 1, from: 'me', text: 'From the clinic', time: '9:00 AM', file: { name: 'Clinic letter.pdf', size: '240 KB', url: 'http://api/media/1/' } }]);
    await fireEvent.press(screen.getByText('Clinic letter.pdf'));
    expect(open).toHaveBeenCalledWith('http://api/media/1/');
    open.mockRestore();
  });
});
