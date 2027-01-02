/** On a phone the projects are below their summary, so what a press shows is brought into sight (iPhone retest, 1 January 2027). */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui';

const mockWent: string[] = [];
// Each part is named in the order the page asks for them: the project opened, then the list.
jest.mock('@/components/shell/bring-into-view', () => {
  const real = jest.requireActual('@/components/shell/bring-into-view');
  const { useContext, useId, useRef } = jest.requireActual('react');
  return {
    ...real,
    useBringIntoView: () => {
      const host = useContext(real.ScrollHost);
      const part = useRef(null);
      const id = useId();
      return [part, () => mockWent.push(`${host ? '' : 'no scroll '}${id}`)];
    },
  };
});
jest.mock('expo-router', () => ({ router: {}, usePathname: () => '/learn/projects', useLocalSearchParams: () => ({}), useIsFocused: () => true }));
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) }));
jest.mock('@/features/learner/subjects/project-api', () => ({ useLearnerProject: () => ({}), useLearnerProjects: () => ({}) }));
jest.mock('@/features/learner/records-api', () => ({}));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual('react-native-safe-area-context'), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/lib/mock', () => ({ DESIGN_DATA: true, mockData: () => ({ iconArt: new Map(), learner: jest.requireActual('@/mock/projects') }) }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import ProjectsScreen from '@/app/(app)/learn/projects';

beforeEach(async () => {
  mockWent.length = 0;
  await render(
    <ShellContext.Provider value={{ inShell: true, wide: false } as never}>
      <ProjectsScreen />
    </ShellContext.Provider>,
  );
});

it('moves nothing as the page opens', () => {
  expect(mockWent).toEqual([]);
});

it('goes down to the list when a summary card filters it', async () => {
  await fireEvent.press(screen.getByText('18% of projects'));
  expect(mockWent).toHaveLength(1);
  expect(mockWent[0]).not.toContain('no scroll');
});

it('opens a project at its top, and comes back to the list', async () => {
  await fireEvent.press(screen.getAllByRole('button', { name: /Group|Individual|weeks|•/ })[0]);
  expect(screen.getByText('All projects')).toBeTruthy();
  expect(mockWent).toHaveLength(1);
  await fireEvent.press(screen.getByText('All projects'));
  expect(mockWent).toHaveLength(2);
  expect(mockWent[1]).not.toBe(mockWent[0]);
  expect(mockWent.join()).not.toContain('no scroll');
});
