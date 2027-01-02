/** Two teammates writing in the same milestone: the second is told, and sees the words from both before saving again. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { useLearnerProject, useProjectWork } from './project-api';
import { Milestones } from './ProjectSteps';

const mockGet = jest.fn();
const mockPut = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), PUT: (...a: unknown[]) => mockPut(...a), POST: (...a: unknown[]) => mockPost(...a) } }));

const milestone = { id: 5, position: 1, title: 'Plan the beds', description: '', evidence_kind: 'research_notes', due_on: null };
const view = (evidence: string) => ({
  learner_id: 1,
  activity: { id: 9, status: 'published', project: { milestones: [milestone] } },
  team: {
    id: 3, status: 'active', reviewed: true, members: [], journal: [], reviews: [], final_report: '',
    work: [{ milestone_id: 5, status: 'in_progress', evidence, saved_by: 'Ruth', saved_at: '2026-12-25T08:00:00Z', submitted_at: null, versions: [] }],
  },
  attempt: null,
  defence: null,
});

function Page() {
  const project = useLearnerProject('class-49', 9);
  const work = useProjectWork('class-49', 9);
  const seen = project.data;
  return seen?.team && seen.activity.project ? <Milestones brief={seen.activity.project} team={seen.team} work={work} open /> : null;
}

test('words a teammate saved first are joined with the learner’s, never replaced', async () => {
  mockGet.mockResolvedValue({ data: view('Two beds.') });
  mockPut.mockResolvedValueOnce({ error: { code: 'stale_revision', detail: 'This was changed since you opened it.' } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
  const box = await screen.findByDisplayValue('Two beds.');
  await fireEvent.changeText(box, 'Two beds. Bed 1 is 2 m long.');

  mockGet.mockResolvedValue({ data: view('Two beds. Ruth measured bed 2.') });
  await act(async () => {
    await Promise.resolve(fireEvent.press(screen.getByRole('button', { name: 'Save' }))).catch(() => undefined);
  });
  expect(mockPut.mock.calls[0][1].body).toEqual({ text: 'Two beds. Bed 1 is 2 m long.', was: 'Two beds.' });
  await screen.findByText(/also changed on another device/);
  await waitFor(() => expect(screen.getByLabelText(/notes/i).props.value).toMatch(/Bed 1 is 2 m long\.[\s\S]*Ruth measured bed 2|Ruth measured bed 2[\s\S]*Bed 1 is 2 m long/));

  const both = screen.getByLabelText(/notes/i).props.value as string;
  mockPut.mockResolvedValueOnce({ data: view(both) });
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(mockPut.mock.calls[1][1].body).toEqual({ text: both.trim(), was: 'Two beds. Ruth measured bed 2.' });
  client.clear();
});

test('the word about a clash stands in the milestone that was saved, and goes once it is handed in', async () => {
  const second = { ...milestone, id: 6, position: 2, title: 'Plant the beds' };
  const two = (evidence: string) => {
    const v = view(evidence);
    return { ...v, activity: { ...v.activity, project: { milestones: [milestone, second] } } };
  };
  mockGet.mockResolvedValue({ data: two('Two beds.') });
  mockPut.mockReset().mockResolvedValueOnce({ error: { code: 'stale_revision', detail: 'This was changed since you opened it.' } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
  await screen.findByDisplayValue('Two beds.');
  await act(async () => {
    await Promise.resolve(fireEvent.press(screen.getAllByRole('button', { name: 'Save' })[0])).catch(() => undefined);
  });
  await screen.findByText(/also changed on another device/);
  const drawn = JSON.stringify(screen.toJSON());
  expect(drawn.indexOf('also changed on another device')).toBeLessThan(drawn.indexOf('Plant the beds'));

  mockPost.mockResolvedValue({ data: two('Two beds.') });
  await fireEvent.press(screen.getAllByRole('button', { name: 'Hand In' })[0]);
  await waitFor(() => expect(screen.queryByText(/also changed on another device/)).toBeNull());
  client.clear();
});
