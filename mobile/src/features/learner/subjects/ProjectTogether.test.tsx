/** Two teammates writing in the same milestone: the second is told, and sees the words from both before saving again. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { useLearnerProject, useProjectWork } from './project-api';
import { Milestones } from './ProjectSteps';

const mockGet = jest.fn();
const mockPut = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), PUT: (...a: unknown[]) => mockPut(...a), POST: jest.fn() } }));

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
