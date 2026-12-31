import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { PassportActions } from './SharePassport';

const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost', api: { POST: (path: string) => mockPost(path) } }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
const mockCopy = jest.fn(async (_: string) => true);
jest.mock('@/lib/save-text', () => ({ ...jest.requireActual('@/lib/save-text'), copyText: (t: string) => mockCopy(t), shareText: async (t: string) => void mockCopy(t), webOrigin: () => 'https://maple.test' }));

const P = { learner: 'Liam Okello', id: 'MLP-UG-2026-1', records: [], certificates: [], selfStudy: [] };

// Acceptance audit A100: "Share with QR" showed no QR code and said nothing.
describe('sharing a Learning Passport', () => {
  it('shows a QR code and the link, good until the day the server says, and sends it', async () => {
    mockPost.mockResolvedValue({ data: { path: '/passport/abc', expires_at: '2027-01-30T09:00:00Z' } });
    await render(<PassportActions p={P} />);
    await fireEvent.press(screen.getByText('Share with QR'));
    await waitFor(() => expect(screen.getByText('https://maple.test/passport/abc')).toBeTruthy());
    expect(screen.getByLabelText('QR code that opens your Learning Passport')).toBeTruthy();
    expect(screen.getByText(/works until 30 Jan 2027/)).toBeTruthy();
    await fireEvent.press(screen.getByText(/^(Copy|Send) link$/));
    expect(mockCopy).toHaveBeenCalledWith(expect.stringContaining('https://maple.test/passport/abc'));
    await fireEvent.press(screen.getByText('Close'));
  });

  it('says why when no link could be made, and tries again', async () => {
    mockPost.mockResolvedValueOnce({ error: { detail: 'Too many tries. Wait a minute.' } }).mockResolvedValueOnce({ data: { path: '/passport/xyz', expires_at: '2027-01-30T09:00:00Z' } });
    await render(<PassportActions p={P} />);
    await fireEvent.press(screen.getByText('Share with QR'));
    await waitFor(() => expect(screen.getByText('Too many tries. Wait a minute.')).toBeTruthy());
    await fireEvent.press(screen.getByText('Try again'));
    await waitFor(() => expect(screen.getByText('https://maple.test/passport/xyz')).toBeTruthy());
  });
});
