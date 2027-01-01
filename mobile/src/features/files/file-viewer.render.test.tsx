/** A learner's file opens in Maple: its kind comes from the server, and the files beside it are one press away. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text as mockText } from 'react-native';

import { FileViewerHost } from './FileViewerHost';
import { closeFiles, openWorkFile } from './open-file';

const mockTypes: Record<string, string> = {};
const mockSaved: string[] = [];
const mockDropped: string[] = [];
const mockOut: string[] = [];
const mockSound: { url: string; toggled: number } = { url: '', toggled: 0 };
let mockPath = '/teach/grading/1';

jest.mock('expo-router', () => ({ usePathname: () => mockPath }));
jest.mock('react-native-safe-area-context', () => ({
  initialWindowMetrics: null,
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/features/learner/exams/apply/documentFiles', () => ({
  readFile: async (path: string) => {
    if (!mockTypes[path]) throw new Error('offline');
    return { bytes: new TextEncoder().encode('Profit = 20,000').buffer, type: mockTypes[path] };
  },
  downloadPath: async (_path: string, name: string) => void mockSaved.push(name),
  openPath: async (_path: string, name: string) => void mockOut.push(name),
}));
jest.mock('@/lib/files/local-file', () => ({
  localUri: async (_b: ArrayBuffer, _t: string, name: string) => `file:///${name}`,
  pageAddress: async () => 'data:application/pdf;base64,AA',
}));
jest.mock('@/lib/files/forget-file', () => ({ forgetFile: (uri: string) => void mockDropped.push(uri) }));
jest.mock('@/lib/media/use-sound', () => ({
  useSound: (url: string) => {
    mockSound.url = url;
    return { status: { currentTime: 21, duration: 52 }, playing: false, toggle: () => (mockSound.toggled += 1) };
  },
}));
jest.mock('@/features/learner/reader/PdfPages', () => {
  const T = mockText;
  return {
    PdfPages: ({ zoom, onLoad, onPosition }: { zoom: number; onLoad: (b: object) => void; onPosition: (p: object) => void }) => (
      <T
        onPress={() => {
          onLoad({ pages: 6 });
          onPosition({ page: 2, offset: 0 });
        }}>{`pages at ${zoom}`}</T>
    ),
  };
});

const file = (name: string, type: string, addedAt?: string) => {
  mockTypes[`/f/${name}`] = type;
  return { path: `/f/${name}`, name, addedAt };
};
const show = async (at: ReturnType<typeof file>, among = [at]) => {
  await render(<FileViewerHost />);
  await act(async () => openWorkFile(at, { among, about: 'Liam Okello · Audit with files', voice: 'Liam explains the work' }));
  await act(async () => undefined);
};

beforeEach(async () => {
  await act(async () => closeFiles());
  [mockSaved, mockDropped, mockOut].forEach((l) => l.splice(0));
  Object.keys(mockTypes).forEach((k) => delete mockTypes[k]);
  mockSound.toggled = 0;
  mockPath = '/teach/grading/1';
});

test('a scan shows its pages, says which one is on the screen, and can be made larger', async () => {
  await show(file('Scanned pages.pdf', 'application/pdf'));
  expect(screen.getByRole('header', { name: 'Scanned pages.pdf' })).toBeTruthy();
  expect(screen.getByText('Liam Okello · Audit with files')).toBeTruthy();
  await fireEvent.press(await screen.findByText('pages at 1'));
  expect(screen.getByText('Page 2 of 6')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Make larger'));
  expect(screen.getByText('pages at 1.5')).toBeTruthy();
});

test('a recording plays where it is, and says whose it is and when it was made', async () => {
  await show(file('Viva recording.m4a', 'audio/mp4', '2027-01-01T11:01:00Z'));
  expect(await screen.findByText('Liam explains the work')).toBeTruthy();
  expect(screen.getByText(/^Recorded 1 Jan.*, 14:01$/)).toBeTruthy();
  expect([screen.getByText('0:21'), screen.getByText('0:52')]).toHaveLength(2);
  expect(mockSound.url).toMatch(/\.m4a$/);
  await fireEvent.press(screen.getByLabelText('Play the recording'));
  expect(mockSound.toggled).toBe(1);
});

test('Previous and Next turn through the files of the same work, and each copy is taken off the device', async () => {
  const files = [file('one.jpg', 'image/jpeg'), file('two.txt', 'text/plain; charset=utf-8')];
  await show(files[0], files);
  expect(screen.getByText('File 1 of 2')).toBeTruthy();
  expect(screen.getByLabelText('Previous file').props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByLabelText('Next file'));
  expect(await screen.findByText('Profit = 20,000')).toBeTruthy();
  expect(screen.getByText('File 2 of 2')).toBeTruthy();
  expect(mockDropped).toEqual([expect.stringMatching(/\.jpg$/)]);
});

test('a file Maple cannot draw says so and can be saved; one that did not open can be tried again', async () => {
  await show(file('Solution.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
  await fireEvent.press(await screen.findByText('Save file'));
  await act(async () => undefined);
  expect(mockSaved).toEqual(['Solution.docx']);

  const late = { path: '/f/late.txt', name: 'late.txt' };
  await act(async () => openWorkFile(late));
  expect(screen.queryByText('Save file')).toBeNull();
  expect(await screen.findByText('This file did not open')).toBeTruthy();
  mockTypes['/f/late.txt'] = 'text/plain';
  await fireEvent.press(screen.getByText('Try again'));
  expect(await screen.findByText('Profit = 20,000')).toBeTruthy();
});

test('Back closes it, and so does another page', async () => {
  const one = file('one.txt', 'text/plain');
  await show(one);
  await fireEvent.press(screen.getByLabelText('Back'));
  expect(screen.queryByText('File 1 of 1')).toBeNull();
  await act(async () => openWorkFile(one));
  expect(screen.getByText('File 1 of 1')).toBeTruthy();
  mockPath = '/inbox';
  await screen.rerender(<FileViewerHost />);
  expect(screen.queryByText('File 1 of 1')).toBeNull();
});

test('inside a pop-up the file is shown by the pop-up, once', async () => {
  await render(
    <>
      <FileViewerHost />
      <FileViewerHost />
    </>,
  );
  await act(async () => openWorkFile(file('one.txt', 'text/plain')));
  expect(await screen.findAllByText('File 1 of 1')).toHaveLength(1);
});
