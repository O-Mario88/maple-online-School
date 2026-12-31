/**
 * Career Compass's Programs page in a real build (acceptance audit A65): the page and its directory each put back their
 * own copy of the learner's saves on every draw, so opening the page, or saving a program on it, ended in an error.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { mock } from '@/mock';

import { DirectoryView } from './DirectoryViews';
import { savesNow } from './saved';
import { type CC, useCompass } from './useCompass';

jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn(), setParams: jest.fn() } }));

const cc: CC = { ...mock.learner.careerCompass, saved: { ...mock.learner.careerCompass.saved, programs: [] } };

function Programs({ save }: { save: jest.Mock }) {
  const x = useCompass(cc, 'programs', { owner: 'learner-65', save });
  return (
    <>
      <Text>{`${x.saves.programs.length} saved`}</Text>
      <DirectoryView cc={x.cc} phone={false} onCareerPaths={jest.fn()} />
    </>
  );
}

it('opens, and keeps a program the learner saves', async () => {
  const save = jest.fn();
  await render(<Programs save={save} />);
  expect(screen.getByText('0 saved')).toBeTruthy();
  await fireEvent.changeText(screen.getAllByLabelText(/search/i)[0], cc.programs[0].title);
  await fireEvent(screen.getAllByLabelText(/search/i)[0], 'submitEditing');
  await fireEvent.press(screen.getAllByLabelText(/^Save /).at(-1)!);
  expect(screen.getByText('1 saved')).toBeTruthy();
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ saved_programs: [expect.any(String)] }));
});

it('shows a visitor of the public directory nobody’s saves', async () => {
  expect(savesNow().programs).toHaveLength(1);
  await render(<DirectoryView cc={cc} phone={false} onCareerPaths={jest.fn()} canSave={false} />);
  expect(screen.queryAllByLabelText(/^(Save|Saved|Remove) /)).toHaveLength(0);
});
