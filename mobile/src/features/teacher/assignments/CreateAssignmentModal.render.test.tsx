/**
 * The assignment form offers every topic of the subject and every outcome of the topic (acceptance audit A28): it
 * showed the first twelve and the first eight, so Senior 1's Business Arithmetic couldn't be chosen.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { generateRubricFor } from './assignment-builder-data';
import { CreateAssignmentModal } from './CreateAssignmentModal';

const mockTopics = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, name: `Topic number ${i + 1}` }));
const mockOutcomes = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, code: '', description: `Outcome number ${i + 1}` }));
jest.mock('@/features/command/alignment/alignment-api', () => ({ useTopics: (level: number | null, subject: number | null) => ({ data: level && subject ? mockTopics : [] }) }));
jest.mock('@/features/teacher/activities/activities-api', () => ({ useTopicOutcomes: (ids: number[]) => ({ outcomes: ids.length ? mockOutcomes : [] }) }));
const mockAttachable = jest.fn((level: number | null, _subject: number | null, _on: boolean) => ({
  isError: false,
  data: level === 11 ? [{ item: 'f1', name: 'My S1 notes', meta: 'S1 · Notes' }, ...Array.from({ length: 9 }, (_, i) => ({ item: `b${i}`, name: 'Learner’s book', meta: `S1 · Book ${i + 1}` }))] : [],
}));
jest.mock('./assignment-builder-api', () => ({ useAttachable: (level: number | null, subject: number | null, on: boolean) => mockAttachable(level, subject, on) }));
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

it('offers everything the teacher can attach at the class level, and sends the item itself (audit A29)', async () => {
  const onSubmit = jest.fn(async (_: unknown) => ({ status: 'ignored' as const }));
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <CreateAssignmentModal
        visible
        seed={{ title: 'School garden', instructions: 'Read the notes.' }}
        classes={[{ kind: 'school_class', id: 5, title: 'S1', detail: '', learnerIds: [1] }]}
        classesLoading={false}
        classesError={null}
        libraryItems={null}
        busy={false}
        onClose={jest.fn()}
        onSubmit={onSubmit}
      />
    </SafeAreaProvider>,
  );
  await fireEvent.press(screen.getByLabelText(/^Class S1/));
  await fireEvent.press(screen.getByText('+ Attach Resource'));
  expect(screen.getAllByLabelText(/^Attach Learner’s book/)).toHaveLength(9);
  await fireEvent.press(screen.getByLabelText('Attach My S1 notes'));

  await fireEvent.press(screen.getByText('+ Attach Resource'));
  await fireEvent.changeText(screen.getByLabelText('Resource Title'), 'Garden site');
  await fireEvent.changeText(screen.getByLabelText('URL'), 'garden.example.com');
  await fireEvent.press(screen.getByText('Attach Link'));
  expect(screen.getByText('Give the whole web address, starting with https://.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('URL'), 'https://garden.example.com');
  await fireEvent.press(screen.getByText('Attach Link'));

  await fireEvent.press(screen.getByText(/^Publish/));
  expect(onSubmit.mock.calls[0][0]).toMatchObject({
    builder_config: { attachments: [{ item: 'f1', name: 'My S1 notes' }, { name: 'Garden site', url: 'https://garden.example.com' }] },
  });
});

it('ties a rubric line to a learning outcome, with the level each mark shows (audit A09)', async () => {
  const onSubmit = jest.fn(async (_: unknown) => ({ status: 'ignored' as const }));
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <CreateAssignmentModal
        visible
        seed={{ title: 'Percentage profit', instructions: 'Show every step.', maxScore: 20 }}
        classes={[{ kind: 'school_class', id: 5, title: 'S1', detail: '', learnerIds: [1] }]}
        classesLoading={false}
        classesError={null}
        libraryItems={[]}
        busy={false}
        onClose={jest.fn()}
        onSubmit={onSubmit}
      />
    </SafeAreaProvider>,
  );
  const line = generateRubricFor('homework', true)[0];
  // With no topic there is nothing to choose, and the line says what to do first.
  await fireEvent.press(screen.getByLabelText(`Rubric line: ${line.criteria}`));
  expect(screen.getByText('Choose the class, subject and topic in the form first.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Close'));

  await fireEvent.press(screen.getByLabelText(/^Class S1/));
  await fireEvent.press(screen.getByLabelText('Subject Mathematics'));
  await fireEvent.press(screen.getByLabelText('Topic Topic number 14'));
  await fireEvent.press(screen.getByLabelText(`Rubric line: ${line.criteria}`));
  await fireEvent.changeText(screen.getByLabelText('Marks'), '21');
  await fireEvent.press(screen.getByText('Save this line'));
  expect(screen.getByText('Give this line between 1 and 20 marks.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Marks'), String((line.weight * 20) / 100));
  await fireEvent.press(screen.getByLabelText('Learning outcome: None'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Outcome number 3' }));
  await fireEvent.press(screen.getByText('Save this line'));

  await fireEvent.press(screen.getByText(/^Publish/));
  const sent = onSubmit.mock.calls[0][0] as { builder_config: { rubric: { outcome_id?: number; weight: number }[]; curriculum: { outcome_ids: number[] } } };
  expect(sent.builder_config.curriculum.outcome_ids).toEqual([3]);
  expect(sent.builder_config.rubric[0]).toMatchObject({ outcome_id: 3, weight: line.weight });
  expect(sent.builder_config.rubric.slice(1).every((r) => r.outcome_id === undefined)).toBe(true);
});

describe('work opened to be changed (audit A27)', () => {
  const config = {
    format: 'homework' as const,
    require_viva: false,
    allow_late: true,
    allow_resubmit: true,
    class_ids: [],
    school_class_ids: [5],
    attachments: [{ item: 'f1', name: 'My S1 notes', meta: 'S1 · Notes' }],
    rubric: [
      { id: 'r1', criteria: 'Method', description: 'Shows each step.', weight: 60, levels: 4 as const },
      { id: 'r2', criteria: 'Answer', description: 'Is right.', weight: 40, levels: 4 as const },
    ],
    curriculum: { country: 'UG', class_level_id: 11, class_level_name: 'Senior 1', subject_id: 2, subject_name: 'Maths', topic_id: 9, topic_name: 'Profit', outcome_ids: [3, 4], outcome_count: 2 },
    guidance: { mode: 'guided' as const, prompts: { plan: 'What will you find first?' } },
  };
  const dueAt = '2027-03-01T20:59:00.000Z';
  const open = async (standing: 'draft' | 'set' | 'withdrawn', type: 'assignment' | 'test' = 'assignment', modelAnswer?: string, timeLimit: number | null = null) => {
    const onSubmit = jest.fn(async (_payload: unknown, _id?: number) => ({ status: 'ignored' as const }));
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <CreateAssignmentModal
          visible
          seed={{ title: 'Profit', instructions: 'Find the profit.', format: 'homework', maxScore: 20, requireViva: false, attachments: config.attachments, saved: { id: 88, standing, type, dueAt, config, modelAnswer, timeLimit } }}
          classes={[
            { kind: 'space', id: 1, title: 'Another class', detail: '', learnerIds: [8] },
            { kind: 'school_class', id: 5, title: 'S1', detail: '', learnerIds: [1] },
          ]}
          classesLoading={false}
          classesError={null}
          libraryItems={[]}
          busy={false}
          onClose={jest.fn()}
          onSubmit={onSubmit}
        />
      </SafeAreaProvider>,
    );
    return onSubmit;
  };

  it('opens a draft as it was saved, and sends back everything the teacher left alone', async () => {
    const onSubmit = await open('draft');
    expect(screen.getByText('Edit Assignment')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Title'), 'Profit and loss');
    await fireEvent.press(screen.getByText('Save Draft'));
    expect(onSubmit).toHaveBeenLastCalledWith({ title: 'Profit and loss', instructions: 'Find the profit.', type: 'assignment', max_score: '20', is_published: false, due_at: dueAt, builder_config: config }, 88);
    await fireEvent.press(screen.getByText('Publish & Assign'));
    expect(onSubmit.mock.lastCall?.[0]).toMatchObject({ is_published: true });
  });

  it('saves set work for its learners, never as a draft, and keeps the kind of work it is', async () => {
    const onSubmit = await open('set', 'test');
    expect(screen.queryByText('Save Draft')).toBeNull();
    expect(screen.queryByText('Publish & Assign')).toBeNull();
    await fireEvent.press(screen.getByLabelText('No due date'));
    await fireEvent.press(screen.getByText('Save changes'));
    const sent = onSubmit.mock.lastCall?.[0] as { is_published: boolean; type: string };
    expect(sent).toMatchObject({ is_published: true, type: 'test' });
    expect(sent).not.toHaveProperty('due_at');
  });

  it('keeps the model answer it was saved with, apart from what learners are sent with the work', async () => {
    const onSubmit = await open('set', 'assignment', 'Profit = 500 − 400 = 100');
    expect(screen.getByLabelText('Model answer').props.value).toBe('Profit = 500 − 400 = 100');
    await fireEvent.press(screen.getByText('Save changes'));
    const sent = onSubmit.mock.lastCall?.[0] as { model_answer?: string; builder_config: unknown };
    expect(sent.model_answer).toBe('Profit = 500 − 400 = 100');
    expect(JSON.stringify(sent.builder_config)).not.toContain('400');
    await fireEvent(screen.getByLabelText('Show Model Answer'), 'valueChange', false);
    await fireEvent.press(screen.getByText('Save changes'));
    expect(onSubmit.mock.lastCall?.[0]).not.toHaveProperty('model_answer');
  });

  it('times the work by the minutes chosen, and keeps a limit it was saved with', async () => {
    const onSubmit = await open('set', 'assignment', undefined, 90);
    expect(screen.getByLabelText('Time limit: 90 min').props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByText('Save changes'));
    expect(onSubmit.mock.lastCall?.[0]).toMatchObject({ time_limit_minutes: 90 });
    await fireEvent.press(screen.getByLabelText('Time limit: 45 min'));
    expect(screen.getByText(/^The task opens when a learner presses Start/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Save changes'));
    expect(onSubmit.mock.lastCall?.[0]).toMatchObject({ time_limit_minutes: 45 });
    await fireEvent.press(screen.getByLabelText('Time limit: No limit'));
    await fireEvent.press(screen.getByText('Save changes'));
    expect(onSubmit.mock.lastCall?.[0]).not.toHaveProperty('time_limit_minutes');
  });

  it('asks for peer review only with a due date, which is when it opens', async () => {
    const onSubmit = await open('set');
    await fireEvent(screen.getByLabelText('Peer Review'), 'valueChange', true);
    expect(screen.getByText(/two classmates’ typed work without names/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Save changes'));
    expect(onSubmit.mock.lastCall?.[0]).toMatchObject({ peer_review: true });
  });

  it('asks for the wording to be compared only when it is switched on', async () => {
    const onSubmit = await open('draft');
    await fireEvent.press(screen.getByText('Save Draft'));
    expect(onSubmit.mock.lastCall?.[0]).not.toHaveProperty('originality_check');
    await fireEvent(screen.getByLabelText('Originality Check'), 'valueChange', true);
    expect(screen.getByText(/Only you see what matches/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Save Draft'));
    expect(onSubmit.mock.lastCall?.[0]).toMatchObject({ originality_check: true });
  });

  it('asks for the model answer once it is switched on, and says when learners read it', async () => {
    const onSubmit = await open('draft');
    expect(screen.queryByLabelText('Model answer')).toBeNull();
    await fireEvent(screen.getByLabelText('Show Model Answer'), 'valueChange', true);
    expect(screen.getByText('Learners see it with their mark, once the due time has passed.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Save Draft'));
    expect(screen.getByText('Write the model answer, or switch off Show Model Answer.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Model answer'), ' Profit is 100. ');
    await fireEvent.press(screen.getByText('Save Draft'));
    expect(onSubmit.mock.lastCall?.[0]).toMatchObject({ model_answer: 'Profit is 100.' });
  });
});

it('offers only what Maple does with the work, and says what happens to late work (audit A30)', async () => {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <CreateAssignmentModal
        visible
        classes={[{ kind: 'school_class', id: 5, title: 'S1', detail: '', learnerIds: [1] }]}
        classesLoading={false}
        classesError={null}
        libraryItems={[]}
        busy={false}
        onClose={jest.fn()}
        onSubmit={jest.fn(async () => ({ status: 'ignored' as const }))}
      />
    </SafeAreaProvider>,
  );
  expect(screen.getByText('Handing in closes at the due time.')).toBeTruthy();
  await fireEvent(screen.getByLabelText('Allow Late Submissions'), 'valueChange', true);
  expect(screen.getByText('Late work is still taken. You and the learner both see how late it was.')).toBeTruthy();
  expect(screen.queryByText('Handing in closes at the due time.')).toBeNull();
  // With no due date nothing can be late.
  await fireEvent.press(screen.getByLabelText('No due date'));
  expect(screen.queryByText(/^Late work is still taken/)).toBeNull();
});
