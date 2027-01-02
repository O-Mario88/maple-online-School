/** The typed page in the phone apps: it fills its box to type in, and says "Leave full screen" only when it is. */
import { render } from '@testing-library/react-native';

import type { SolutionPageProps } from './editor-props';
import { SolutionEditor } from './SolutionEditor';

const mockPage = jest.fn((_props: object) => null);
jest.mock('./SolutionDom', () => ({ __esModule: true, default: (props: object) => mockPage(props) }));

const page: SolutionPageProps = { solution: 'x', finalAnswer: '', picture: '', pictureName: '', editable: true, full: false, onChange: jest.fn(), onFull: jest.fn() };

beforeEach(() => mockPage.mockClear());

it.each([
  ['work being typed in the page', { editable: true, full: false }, { full: false, fills: true }],
  ['work being typed in full screen', { editable: true, full: true }, { full: true, fills: true }],
  ['work only read, as tall as it needs', { editable: false, full: false }, { full: false, fills: false }],
])('%s', async (_name, given, expected) => {
  await render(<SolutionEditor {...page} {...given} />);
  expect(mockPage).toHaveBeenLastCalledWith(expect.objectContaining(expected));
});
