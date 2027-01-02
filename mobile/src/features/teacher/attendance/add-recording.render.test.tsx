/** A class gets its recording from those saved on Maple, or from a video the teacher uploads; never by a web address. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { AddRecording, matching } from './AddRecording';
import type { SavedRecording } from './recordings-api';

const rec = (id: number, title: string, over: Partial<SavedRecording> = {}): SavedRecording => ({ id, title, class: 'S1 Mathematics', subject: 'Mathematics', held_at: '2026-12-31T09:00:00+03:00', seconds: 2700, ...over });
let mockSaved: { recordings: SavedRecording[]; uploads: boolean };
const mockChoose = jest.fn();
const mockUpload = jest.fn();
const mockPick = jest.fn();
jest.mock('./recordings-api', () => ({
  useSavedRecordings: () => ({ data: mockSaved, isPending: false, isError: false }),
  useRecordingActions: () => ({ choose: mockChoose, upload: mockUpload }),
}));
jest.mock('@/features/learner/exams/apply/documentFiles', () => ({ pickFiles: () => mockPick() }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  mockSaved = { recordings: [rec(7, 'Ratio'), rec(8, 'Percentages')], uploads: true };
});

const open = async () => {
  const onClose = jest.fn();
  await render(<AddRecording lesson={4} visible onClose={onClose} />);
  return onClose;
};

it('puts the recording the teacher picks with the class, and asks for no web address', async () => {
  const onClose = await open();
  expect(screen.queryByLabelText('Web address')).toBeNull();
  await fireEvent.press(screen.getByText('Add Recording'));
  expect(mockChoose).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('radio', { name: /Percentages, S1 Mathematics/ }));
  await fireEvent.press(screen.getByText('Add Recording'));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(mockChoose).toHaveBeenCalledWith(8);
});

it('shows how much of a video has gone, stays open until it is there, and can be stopped', async () => {
  mockPick.mockResolvedValue([{ uri: 'file:///class.mp4', name: 'class.mp4', type: 'video/mp4' }]);
  let watch: { onProgress: (n: number) => void; signal: AbortSignal } | undefined;
  mockUpload.mockImplementation((_film, w) => {
    watch = w;
    return new Promise((_, no) => w.signal.addEventListener('abort', () => no(new Error('Called off'))));
  });
  const onClose = await open();
  await fireEvent.press(screen.getByText('Upload a video'));
  await act(async () => watch?.onProgress(0.4));
  expect(screen.getByText('Uploading class.mp4')).toBeTruthy();
  expect(screen.getByText('40%')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Close'));
  expect(onClose).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Stop'));
  await waitFor(() => expect(screen.getByText('Upload a video')).toBeTruthy());
  expect(screen.queryByText('Called off')).toBeNull();
});

it("says in the server's words why a video was not taken", async () => {
  mockPick.mockResolvedValue([{ uri: 'file:///class.mov', name: 'class.mov', type: 'video/quicktime' }]);
  mockUpload.mockRejectedValue(new Error('Many phones can’t play this kind of video.'));
  const onClose = await open();
  await fireEvent.press(screen.getByText('Upload a video'));
  expect(await screen.findByText('Many phones can’t play this kind of video.')).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});

it('says so when there are none yet, and offers no upload where Maple takes none', async () => {
  mockSaved = { recordings: [], uploads: false };
  await open();
  expect(screen.getByText(/None yet/)).toBeTruthy();
  expect(screen.queryByText('Upload a video')).toBeNull();
  expect(screen.queryByText('Add Recording')).toBeNull();
});

it('finds a recording by words of its lesson, class or subject', () => {
  const all = [rec(1, 'Ratio'), rec(2, 'Cells', { class: 'S2 Biology', subject: 'Biology' })];
  expect(matching(all, 's2 cell').map((r) => r.id)).toEqual([2]);
  expect(matching(all, '').length).toBe(2);
});
