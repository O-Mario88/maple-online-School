import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { MessageSheet } from './MessageSheet';

const mockPost = jest.fn();
const mockToast = jest.fn();
let mockMe: { role: string } = { role: 'parent' };

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/toast', () => ({ toast: (...args: unknown[]) => mockToast(...args) }));
jest.mock('@/lib/auth/auth-context', () => ({
  useAuth: () => ({ status: 'signedIn' }),
  useMe: () => ({ data: mockMe }),
}));
jest.mock('@/lib/api/client', () => ({
  ...jest.requireActual('@/lib/api/client'),
  api: { POST: (...args: unknown[]) => mockPost(...args) },
}));

const url = '/api/v1/storefronts/{handle}/messages/';
const path = { handle: 'sarah-kimani' };

beforeEach(() => {
  jest.clearAllMocks();
  mockMe = { role: 'parent' };
});

async function write(text: string) {
  await fireEvent.changeText(screen.getByLabelText('Message to Sarah Kimani'), text);
  await fireEvent.press(screen.getByText('Send message'));
}

describe('Message on a teacher’s page', () => {
  it('sends to the teacher, after a parent of two says which child it is about', async () => {
    const onClose = jest.fn();
    mockPost
      .mockResolvedValueOnce({
        error: { code: 'which_child', detail: 'Choose which of your children this is about.', children: [{ id: 7, name: 'Amina Okello' }, { id: 9, name: 'Daniel Okello' }] },
      })
      .mockResolvedValueOnce({ data: { id: 41 } });
    await render(<MessageSheet teacher="Sarah Kimani" handle="sarah-kimani" live visible onClose={onClose} />);

    await write('Can Daniel join Saturday’s session?');
    expect(mockPost).toHaveBeenLastCalledWith(url, { params: { path }, body: { body: 'Can Daniel join Saturday’s session?' } });
    expect(await screen.findByText('Choose which of your children this is about.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Daniel Okello'));
    await fireEvent.press(screen.getByText('Send message'));
    await waitFor(() =>
      expect(mockPost).toHaveBeenLastCalledWith(url, { params: { path }, body: { body: 'Can Daniel join Saturday’s session?', student: 9 } }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockToast).toHaveBeenCalledWith("Message sent to Sarah Kimani. You'll find the reply in Messages.");
  });

  it('shows why the server held a message back', async () => {
    mockPost.mockResolvedValueOnce({ error: { code: 'held_back', detail: 'Please keep it kind. Messages are moderated.' } });
    await render(<MessageSheet teacher="Sarah Kimani" handle="sarah-kimani" live visible onClose={jest.fn()} />);
    await write('Hello there');
    expect(await screen.findByText('Please keep it kind. Messages are moderated.')).toBeTruthy();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('checks a message in the app before it is sent', async () => {
    await render(<MessageSheet teacher="Sarah Kimani" handle="sarah-kimani" live visible onClose={jest.fn()} />);
    await write('Call me on 0772 123 456');
    expect(screen.getByText('Phone numbers and email addresses are hidden to keep everyone safe.')).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('tells a learner they will hear when the teacher replies', async () => {
    mockMe = { role: 'student' };
    mockPost.mockResolvedValueOnce({ data: { id: 42 } });
    await render(<MessageSheet teacher="Sarah Kimani" handle="sarah-kimani" live visible onClose={jest.fn()} />);
    await write('Can you help me with fractions?');
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith("Message sent to Sarah Kimani. We'll tell you when they reply."));
  });

  it('keeps the design build’s sheet as it was, sending nothing', async () => {
    const onClose = jest.fn();
    await render(<MessageSheet teacher="Sarah Kimani" handle="sarah-kimani" live={false} visible onClose={onClose} />);
    await write('Can you help me with fractions?');
    expect(mockPost).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
