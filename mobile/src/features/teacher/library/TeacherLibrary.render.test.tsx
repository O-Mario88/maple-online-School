import { fireEvent, render, screen } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui';
import { teacherLibrary } from '@/mock/teacher-library';

import type { TeacherLibrary } from './library-data';
import { NewVersion } from './NewVersion';
import { TeacherLibraryDesk, TeacherLibraryPhone, type TeacherLibraryLive } from './TeacherLibraryViews';

const versions = [{ version: 1, name: 'good.pdf', line: '30 Dec 2026 · used in 1 assignment', changed: '', badge: 'In use' }];
const used = { assignments: 1, activities: 0, classes: 0 };
const file = { name: 'good-corrected.pdf', blob: { size: 1_200_000 } as Blob };

function desk(live: Partial<TeacherLibraryLive>) {
  return (
    <ShellContext.Provider value={{ inShell: true, wide: true }}>
      <TeacherLibraryDesk lib={teacherLibrary as unknown as TeacherLibrary} me={{} as never} live={live as TeacherLibraryLive} />
    </ShellContext.Provider>
  );
}

describe('the chosen file', () => {
  it('lists its versions, opens one and offers a new one', async () => {
    const openVersion = jest.fn();
    const addVersion = jest.fn();
    await render(desk({ openVersion, addVersion }));
    expect(screen.queryByText('Question 4 had the wrong total.')).toBeNull();
    await fireEvent.press(screen.getByText('Versions'));
    expect(screen.getByText('Question 4 had the wrong total.')).toBeTruthy();
    expect(screen.queryByText('Description')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Open version 1'));
    await fireEvent.press(screen.getByLabelText('Add a new version'));
    expect(openVersion).toHaveBeenCalledWith(1);
    expect(addVersion).toHaveBeenCalled();
    await screen.unmount();
  });

  it('says on Share how a class and the whole school get it', async () => {
    const libraryReview = jest.fn();
    await render(desk({ libraryReview }));
    await fireEvent.press(screen.getAllByText('Share')[0]);
    expect(screen.getByText(/attach it to an assignment/)).toBeTruthy();
    expect(screen.queryByText('Description')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Library review'));
    expect(libraryReview).toHaveBeenCalled();
    await screen.unmount();
  });
});

describe('adding a new version', () => {
  it('needs the file and what changed, then sends both with the choice about work', async () => {
    const add = jest.fn().mockResolvedValue(null);
    const onClose = jest.fn();
    await render(<NewVersion title="good.pdf" versions={versions} used={used} pick={async () => file} add={add} onClose={onClose} />);
    await fireEvent.press(screen.getByLabelText('Add version 2'));
    expect(add).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Choose the corrected file'));
    expect(await screen.findByText('good-corrected.pdf')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('What changed'), ' Question 4 had the wrong total. ');
    expect(screen.getByText('Learners who already handed in keep the version they worked from.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Open version 2 in the 1 assignment that uses it'));
    await fireEvent.press(screen.getByLabelText('Add version 2'));
    expect(add).toHaveBeenCalledWith({ file, whatChanged: 'Question 4 had the wrong total.', openInWork: false });
    expect(onClose).toHaveBeenCalled();
    await screen.unmount();
  });

  it('stays open and says why a version is refused', async () => {
    const onClose = jest.fn();
    await render(<NewVersion title="good.pdf" versions={versions} used={{ ...used, assignments: 0 }} pick={async () => file} add={async () => 'This is the file you already have.'} onClose={onClose} />);
    await fireEvent.press(screen.getByLabelText('Choose the corrected file'));
    await screen.findByText('good-corrected.pdf');
    await fireEvent.changeText(screen.getByLabelText('What changed'), 'Nothing');
    expect(screen.queryByText(/that uses it/)).toBeNull();
    await fireEvent.press(screen.getByLabelText('Add version 2'));
    expect(await screen.findByText('This is the file you already have.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    await screen.unmount();
  });
});

describe('the file cards on a phone', () => {
  const phone = (lib: TeacherLibrary) => (
    <ShellContext.Provider value={{ inShell: true, wide: false }}>
      <TeacherLibraryPhone lib={lib} me={{} as never} live={{} as TeacherLibraryLive} />
    </ShellContext.Provider>
  );
  const sample = teacherLibrary as unknown as TeacherLibrary;

  it('say what a file is once, and put its size and date on one line', async () => {
    await render(phone({ ...sample, files: sample.files.slice(0, 1), popularResources: [] }));
    expect(screen.getByText('O-Level Maths Past Paper 2023.pdf')).toBeTruthy();
    expect(screen.getByText('2.4 MB · 12 Oct 2026')).toBeTruthy();
    expect(screen.queryByText('PDF • 2.4 MB')).toBeNull();
    await screen.unmount();
  });

  it('show a picture file its own picture, and its mark when the picture cannot be had', async () => {
    const picture = sample.files.find((f) => f.kind === 'png')!;
    const own = { uri: 'http://api.test/api/v1/library/files/p1/?token=t' };
    await render(phone({ ...sample, files: [{ ...picture, videoThumb: own }], popularResources: [] }));
    expect(screen.queryByText('IMG')).toBeNull();
    await screen.rerender(phone({ ...sample, files: [picture], popularResources: [] }));
    expect(screen.getByText('IMG')).toBeTruthy();
    await screen.unmount();
  });
});
