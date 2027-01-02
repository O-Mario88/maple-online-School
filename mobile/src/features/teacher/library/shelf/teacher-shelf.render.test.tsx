import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui';
import { teacherLibrary } from '@/mock/teacher-library';

import type { TeacherLibraryLive } from '../library-actions';
import type { TeacherLibrary } from '../library-data';
import { NewVersion } from '../NewVersion';
import { TeacherShelf } from './TeacherShelf';

const mockMaker = jest.fn();
jest.mock('../front/FrontMaker', () => ({ FrontMaker: (p: unknown) => (mockMaker(p), null) }));

const versions = [{ version: 1, name: 'good.pdf', line: '30 Dec 2026 · used in 1 assignment', changed: '', badge: 'In use' }];
const used = { assignments: 1, activities: 0, classes: 0 };
const file = { name: 'good-corrected.pdf', blob: { size: 1_200_000 } as Blob };

const lib = teacherLibrary as TeacherLibrary;
const first = lib.files[0];
const chosen = { ...lib.selectedFile, id: first.id };

function shelf(live: Partial<TeacherLibraryLive> | undefined, over: Partial<TeacherLibrary> = {}, more: { wide?: boolean; trash?: boolean } = {}) {
  return (
    <ShellContext.Provider value={{ inShell: true, wide: more.wide ?? true }}>
      <TeacherShelf lib={{ ...lib, selectedFile: chosen, ...over }} live={live as TeacherLibraryLive} trash={more.trash} />
    </ShellContext.Provider>
  );
}
const details = 'O-Level Maths Past Paper 2023';
const openDetails = () => fireEvent.press(screen.getAllByText(details).at(-1)!);
beforeEach(() => void mockMaker.mockClear());

describe('the files', () => {
  it('say what they are in words, with their subject and class, and never as a badge of their kind', async () => {
    await render(shelf({}, { files: [first] }));
    expect(screen.getByText('PDF · 2.4 MB')).toBeTruthy();
    expect(screen.getByText('Mathematics · S4')).toBeTruthy();
    expect(screen.queryByText('PDF')).toBeNull();
    expect(screen.queryByText(/\.pdf/)).toBeNull();
    await screen.unmount();
  });

  it.each([true, false])('show a file with no picture of its own a drawn cover that says it is a teacher’s (laptop: %s)', async (wide) => {
    const word = lib.files.find((f) => f.kind === 'docx')!;
    await render(shelf({}, { files: [word, { ...first, videoThumb: { uri: 'http://api.test/front' } }] }, { wide }));
    expect(screen.getAllByText('TEACHER’S FILE', { includeHiddenElements: true })).toHaveLength(1);
    await screen.unmount();
  });

  it('open, and are kept in Favorites by the heart or taken out again', async () => {
    const open = jest.fn();
    const favorite = jest.fn();
    await render(shelf({ open, favorite }, { files: [first] }));
    await fireEvent.press(screen.getByLabelText(`Open ${details}`));
    expect(open).toHaveBeenCalledWith(first.id);
    await fireEvent.press(screen.getByLabelText(`Add ${details} to Favorites`));
    expect(favorite).toHaveBeenCalledWith(first, true);
    await screen.rerender(shelf({ open, favorite }, { files: [{ ...first, favorite: true }] }));
    await fireEvent.press(screen.getByLabelText(`Remove ${details} from Favorites`));
    expect(favorite).toHaveBeenLastCalledWith({ ...first, favorite: true }, false);
    await screen.unmount();
  });

  it('are narrowed with the folders by the search, and say when nothing matches', async () => {
    await render(shelf({}));
    await fireEvent.changeText(screen.getByLabelText('Search files and folders'), 'exam rev');
    expect(screen.getByText('Exam Revision')).toBeTruthy();
    expect(screen.queryByText('Algebra Worksheets')).toBeNull();
    expect(screen.getByText('No files match your search')).toBeTruthy();
    await screen.unmount();
  });

  it('are counted by type in the place shown, and a type shows its own', async () => {
    const [paper, slides] = lib.files;
    await render(shelf({}, { files: [paper, slides] }));
    const row = (name: string) => screen.getByRole('button', { name });
    expect(within(row('All Resources 2')).getByText('2')).toBeTruthy();
    await fireEvent.press(row('Slide Decks 1'));
    expect(screen.getByText('1–1 of 1 file')).toBeTruthy();
    expect(screen.queryByLabelText(`Open ${details}`)).toBeNull();
    await screen.unmount();
  });

  it('on the screen are drawn a front where they have none', async () => {
    const saveFront = jest.fn();
    await render(shelf({ saveFront }, { files: [first], popularFiles: [lib.files[1]] }));
    expect(mockMaker).toHaveBeenLastCalledWith({ files: [first, lib.files[1]], save: saveFront });
    await screen.unmount();
    mockMaker.mockClear();
    await render(shelf(undefined, { files: [first] }));
    expect(mockMaker).not.toHaveBeenCalled();
    await screen.unmount();
  });

  it('in the trash have no heart, and the way out is named', async () => {
    const openTrash = jest.fn();
    await render(shelf({ openTrash }, { files: [first], popularFiles: [lib.files[1]] }, { trash: true }));
    expect(screen.queryByLabelText(/Favorites$/)).toBeNull();
    expect(screen.queryByText('Popular resources')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Leave Trash'));
    expect(openTrash).toHaveBeenCalled();
    await screen.unmount();
  });
});

describe('on a phone', () => {
  it('puts the places and types in a small box', async () => {
    const openSection = jest.fn();
    await render(shelf({ openSection }, {}, { wide: false }));
    expect(screen.queryByText('School Department')).toBeNull();
    await fireEvent.press(screen.getByText('Places and types'));
    await fireEvent.press(screen.getByText('School Department'));
    expect(openSection).toHaveBeenCalledWith('lf-3');
    await screen.unmount();
  });
});

describe('a file’s box', () => {
  it('opens at once with its own name, and waits for its details', async () => {
    const selectFile = jest.fn();
    await render(shelf({ selectFile }, { files: [first], selectedFile: { ...chosen, id: 'another' } }));
    await openDetails();
    expect(selectFile).toHaveBeenCalledWith(first.id);
    expect(screen.getByLabelText('Loading its details')).toBeTruthy();
    expect(screen.queryByText('Description')).toBeNull();
    await screen.rerender(shelf({ selectFile }, { files: [first] }));
    expect(screen.getByText('Description')).toBeTruthy();
    await screen.unmount();
  });

  it('lists its versions, opens one and offers a new one in a box of its own', async () => {
    const openVersion = jest.fn();
    const addVersion = jest.fn();
    await render(shelf({ selectFile: jest.fn(), openVersion, addVersion }, { files: [first] }));
    await openDetails();
    expect(screen.queryByText('Question 4 had the wrong total.')).toBeNull();
    await fireEvent.press(screen.getByText('Versions'));
    expect(screen.getByText('Question 4 had the wrong total.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Open version 1'));
    expect(openVersion).toHaveBeenCalledWith(1);
    await fireEvent.press(screen.getByLabelText('Add a new version'));
    expect(addVersion).toHaveBeenCalled();
    expect(screen.queryByText('Versions')).toBeNull();
    await screen.unmount();
  });

  it('says only the teacher has it until it is shared', async () => {
    const mine = { ...chosen, sharedFaces: chosen.sharedFaces.slice(0, 1), sharedExtra: '' };
    await render(shelf({ selectFile: jest.fn() }, { files: [first], selectedFile: mine }));
    await openDetails();
    expect(screen.getByText('Only you')).toBeTruthy();
    await screen.rerender(shelf({ selectFile: jest.fn() }, { files: [first] }));
    expect(screen.queryByText('Only you')).toBeNull();
    await screen.unmount();
  });

  it('says on Share how a class and the whole school get it', async () => {
    const libraryReview = jest.fn();
    await render(shelf({ selectFile: jest.fn(), libraryReview }, { files: [first] }));
    await openDetails();
    await fireEvent.press(screen.getAllByText('Share')[0]);
    expect(screen.getByText(/attach it to an assignment/)).toBeTruthy();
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
