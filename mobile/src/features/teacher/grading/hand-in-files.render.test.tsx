/** A learner's handed-in file opens with the others of the same work beside it, and says whose work it is. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { HandInWork } from './HandInWork';

const mockOpen = jest.fn<(...a: unknown[]) => Promise<void>>(async () => undefined);
jest.mock('@/features/files/open-file', () => ({ openWorkFile: (...a: unknown[]) => mockOpen(...a) }));
jest.mock('@/features/learner/work/editor/SolutionEditor', () => ({ SolutionEditor: () => null }));
jest.mock('@/features/learner/records-api', () => ({ learnerAssetSource: () => null }));

const file = (key: string, kind: 'image' | 'audio') => ({ key, name: `${key}.x`, kind, sizeBytes: 900, path: `/f/${key}`, addedAt: null });
const work = { solution: '', finalAnswer: '', graph: '', code: '', codeLanguage: '', files: [file('scans', 'image'), file('viva', 'audio')] };

beforeEach(() => void mockOpen.mockClear());

test.each([
  ['Liam Okello', 'Liam Okello · Audit with files', 'Liam explains the work'],
  ['you', 'Audit with files', 'You explain your work'],
])('opened for %s', async (name, about, voice) => {
  await render(<HandInWork work={work} name={name} title="Audit with files" />);
  await fireEvent.press(screen.getByLabelText('Open viva.x'));
  expect(mockOpen).toHaveBeenCalledWith(work.files[1], { among: work.files, about, voice });
});
