import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ShellContext } from '@/components/ui';
import { teacherLibrary } from '@/mock/teacher-library';

import type { TeacherLibrary } from './library-data';
import { TeacherLibraryDesk, type TeacherLibraryLive, TeacherLibraryPhone } from './TeacherLibraryViews';

const mockBring = jest.fn();
jest.mock('@/components/shell/bring-into-view', () => ({
  ...jest.requireActual('@/components/shell/bring-into-view'),
  useBringIntoView: () => [{ current: null }, mockBring],
}));

const lib = teacherLibrary as unknown as TeacherLibrary;
const first = lib.files[0];
const selectFile = jest.fn();
const live = { selectFile } as unknown as TeacherLibraryLive;
beforeEach(() => void mockBring.mockClear());

const page = (wide: boolean) => (
  <ShellContext.Provider value={{ inShell: true, wide }}>{wide ? <TeacherLibraryDesk lib={lib} me={{} as never} live={live} /> : <TeacherLibraryPhone lib={lib} me={{} as never} live={live} />}</ShellContext.Provider>
);

it('on a phone, goes to the details of the file just pressed: they stand under the whole list', async () => {
  await render(page(false));
  await fireEvent.press(screen.getAllByText(first.title)[0]);
  expect(selectFile).toHaveBeenCalledWith(first.id);
  expect(mockBring).toHaveBeenCalledTimes(1);
  await screen.unmount();
});

it('on a laptop, where the details stand beside the list, moves nothing', async () => {
  await render(page(true));
  await fireEvent.press(screen.getAllByText(first.title)[0]);
  expect(mockBring).not.toHaveBeenCalled();
  await screen.unmount();
});

it('lets a file’s kind be as wide as its word: the phone apps cut "PDF" to "PD"', async () => {
  await render(page(false));
  const box = StyleSheet.flatten(screen.getAllByText('PDF')[0].parent?.props.style);
  expect(box.width).toBeUndefined();
  expect(box.minWidth).toBeGreaterThan(0);
  await screen.unmount();
});
