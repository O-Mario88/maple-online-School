/**
 * The assignment form offers every topic of the subject and every outcome of the topic (acceptance audit A28): it
 * showed the first twelve and the first eight, so Senior 1's Business Arithmetic couldn't be chosen.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CreateAssignmentModal } from './CreateAssignmentModal';

const mockTopics = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, name: `Topic number ${i + 1}` }));
const mockOutcomes = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, code: '', description: `Outcome number ${i + 1}` }));
jest.mock('@/features/command/alignment/alignment-api', () => ({ useTopics: (level: number | null, subject: number | null) => ({ data: level && subject ? mockTopics : [] }) }));
jest.mock('@/features/teacher/activities/activities-api', () => ({ useTopicOutcomes: (ids: number[]) => ({ outcomes: ids.length ? mockOutcomes : [] }) }));
jest.mock('@/lib/curriculum/queries', () => ({ useProgramme: () => ({ data: { tracks: [{ levels: [{ classes: [{ id: 11, name: 'S1', short_name: 'S1', subjects: [{ id: 2, name: 'Mathematics' }] }] }] }] } }) }));

it('offers every topic of the subject and every outcome of the topic', async () => {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <CreateAssignmentModal visible classes={[]} classesLoading={false} classesError={null} libraryItems={[]} busy={false} onClose={jest.fn()} onSubmit={jest.fn()} />
    </SafeAreaProvider>,
  );
  await fireEvent.press(screen.getByLabelText(/^Class S1/));
  await fireEvent.press(screen.getByLabelText('Subject Mathematics'));

  expect(screen.getAllByLabelText(/^Topic Topic number/)).toHaveLength(14);
  await fireEvent.press(screen.getByLabelText('Topic Topic number 14'));
  expect(screen.getAllByLabelText(/^Outcome number/)).toHaveLength(10);
});
