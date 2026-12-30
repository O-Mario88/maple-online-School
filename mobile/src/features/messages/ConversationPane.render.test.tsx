/** What the people in a conversation see of it: here, a file a parent sent with a message (acceptance audit A102). */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { ConversationPane } from './ConversationPane';

const message = (id: number, body: string, file?: { name: string; size_bytes: number; url: string }) => ({
  id, author: { id: 7, name: 'Paula Opio' }, body, created_at: '2026-12-30T09:00:00+03:00', file,
});

jest.mock('@/lib/api/client', () => ({ API_URL: 'http://test-api' }));
jest.mock('@/lib/messages/marks', () => ({ useMarks: () => ({ starred: [] }), flipStar: jest.fn(), markOpened: jest.fn() }));
jest.mock('@/lib/messages/queries', () => ({
  useThread: () => ({
    isPending: false,
    isError: false,
    data: {
      id: 3, subject: 'Absence', category: 'academic', student: { id: 1, name: 'Liam Opio' }, staff: { id: 2, name: 'Tessa Auma' }, can_reply: true,
      messages: [message(1, 'Good morning.'), message(2, 'The clinic’s letter.', { name: 'Clinic letter.pdf', size_bytes: 240_000, url: '/api/v1/media/abc/?exp=1' })],
    },
  }),
  useUpdateThreadState: () => ({ isPending: false, mutate: jest.fn() }),
  useReply: () => ({ busy: false, submit: jest.fn() }),
}));

it('shows the teacher the file a parent sent, and opens it', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<ConversationPane threadId={3} meId={2} meName="Tessa Auma" />);
  expect(screen.getAllByLabelText(/^Open /)).toHaveLength(1);
  expect(screen.getByText('240 KB')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Open Clinic letter.pdf'));
  expect(open).toHaveBeenCalledWith('http://test-api/api/v1/media/abc/?exp=1');
  open.mockRestore();
});
