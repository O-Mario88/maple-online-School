/** The class heatmap on a phone: a real subject's fourteen topics, and the learner a teacher presses. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui';
import { masteryHeatmap } from '@/mock/teacher-learners';

import { matrixWidth } from './learners-data';
import { SampleTeacherLearnersScreen } from './TeacherLearnersScreen';

const mockFollow = jest.fn();
jest.mock('@/components/shell/bring-into-view', () => {
  const real = jest.requireActual('@/components/shell/bring-into-view');
  const { useContext } = jest.requireActual('react');
  return {
    ...real,
    useNextInSight: (who: unknown, arrived: boolean, follow: boolean) => {
      mockFollow(who, arrived, follow, useContext(real.ScrollHost) !== null);
      return { current: null };
    },
  };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useLocalSearchParams: () => ({}), useIsFocused: () => true, usePathname: () => '/teach/learners' }));
beforeEach(() => void mockFollow.mockClear());

const LONG = 'Rectangular Cartesian Coordinates in 2 Dimensions';
const sample = masteryHeatmap;
const [topic] = sample.competencies;
const fourteen = {
  ...sample,
  competencies: Array.from({ length: 14 }, (_, i) => ({ ...topic, key: `t${i}`, singleLine: i === 3 ? LONG : `Topic ${i + 1}` })),
  students: sample.students.map((s) => ({ ...s, scores: Array.from({ length: 14 }, () => 60) })),
};

const draw = (m: typeof sample, wide: boolean) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ShellContext.Provider value={{ inShell: true, wide }}>
        <SampleTeacherLearnersScreen m={m} />
      </ShellContext.Provider>
    </SafeAreaProvider>,
  );

test('a long topic name does not push the first scores off a phone: the table is as wide as its columns need', async () => {
  await draw(fourteen as unknown as typeof sample, false);
  const table = screen.getByTestId('heatmap-table');
  expect(StyleSheet.flatten(table.props.style).width).toBe(matrixWidth(14));
  expect(matrixWidth(14)).toBeLessThan(1600);
  expect(matrixWidth(sample.competencies.length)).toBeGreaterThanOrEqual(740);
});

test('on a phone, pressing a learner goes to their panel, again each time; opening the page moves nothing', async () => {
  await draw(sample, false);
  const before = mockFollow.mock.lastCall;
  expect(before?.[2]).toBe(true);
  // A phone scrolls only through the page's own scroll, which the page has to hand over.
  expect(before?.[3]).toBe(true);
  const [first] = screen.getAllByRole('button', { name: /^Inspect / });
  await fireEvent.press(first);
  const once = mockFollow.mock.lastCall;
  expect(once?.[0]).not.toBe(before?.[0]);
  await fireEvent.press(first);
  expect(mockFollow.mock.lastCall?.[0]).not.toBe(once?.[0]);
});

test('on a laptop the panel stands beside the heatmap, so the page stays where it is', async () => {
  await draw(sample, true);
  expect(mockFollow.mock.lastCall?.[2]).toBe(false);
});

test('on a phone the tabs have the row to themselves, with the search under them, and a figure’s words are never cut', async () => {
  await draw(sample, false);
  const row = StyleSheet.flatten(screen.getByTestId('students-toolbar').props.style);
  expect(row.flexDirection).toBe('column');
  expect(row.alignItems).toBe('stretch');
  expect(screen.getByText(/^Needs Support \(/).props.numberOfLines).toBeUndefined();
});

test('on a laptop the search stands beside the tabs', async () => {
  await draw(sample, true);
  expect(StyleSheet.flatten(screen.getByTestId('students-toolbar').props.style).flexDirection).toBe('row');
});
