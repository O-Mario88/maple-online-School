/**
 * Marking one learner opens the next. Where the assessment sits under the work, the page goes up to the new
 * learner's name, so a mark meant for one learner is never given to another. Found on the iPhone.
 */
import { render } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mock } from '@/mock';

import { useSampleMarking } from './marking-sample';
import { MarkingPage } from './MarkingPage';

const mockFollow = jest.fn();
jest.mock('@/components/shell/bring-into-view', () => ({
  ...jest.requireActual('@/components/shell/bring-into-view'),
  useNextInSight: (who: unknown, arrived: boolean, follow: boolean) => {
    mockFollow(who, arrived, follow);
    return { current: null };
  },
}));

function Sample({ learner, arrived = true }: { learner: string; arrived?: boolean }) {
  const { view, actions } = useSampleMarking(mock.teacher.markingWorkspace, 'assessed');
  const open = view.open ? { ...view.open, row: { ...view.open.row, id: learner }, submission: arrived ? view.open.submission : null } : view.open;
  return <MarkingPage view={{ ...view, open }} actions={actions} />;
}

const page = (learner: string, width: number, arrived?: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <Sample learner={learner} arrived={arrived} />
  </SafeAreaProvider>
);

const windowOf = (width: number) => {
  const size = { width, height: 900, scale: 1, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
};

test.each([390, 1000])('at %i wide the page follows the open learner, and knows whether their work has arrived', async (width) => {
  windowOf(width);
  const drawn = await render(page('first', width));
  expect(mockFollow).toHaveBeenLastCalledWith('first', true, true);
  await drawn.rerender(page('second', width, false));
  expect(mockFollow).toHaveBeenLastCalledWith('second', false, true);
});

test('with the three columns side by side the page stays where it is', async () => {
  windowOf(1440);
  await render(page('first', 1440));
  expect(mockFollow).toHaveBeenLastCalledWith('first', true, false);
});
