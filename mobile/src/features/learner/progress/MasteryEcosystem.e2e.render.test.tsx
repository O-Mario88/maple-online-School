/**
 * End-to-end rendered UI integration tests across all four collaborative stakeholders:
 * 1. Learner Mastery Intelligence (separate indicators, clickable Subject Mastery Matrix,
 *    Accessible Table heatmap toggle, How Your Mastery Is Calculated + Engagement separation)
 * 2. Teacher Support Case & Structured Intervention assignment
 * 3. Parent Weekly Learning Report & private Send Encouragement
 * 4. Institution Academic Intelligence Centre & independent learner exclusion
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ShellContext } from '@/components/ui/screen';

jest.mock('@/lib/mock', () => ({ mockData: () => ({ preview: true }) }));
jest.mock('@/lib/api/client', () => ({
  api: { GET: jest.fn(), POST: jest.fn(), PATCH: jest.fn(), DELETE: jest.fn(), PUT: jest.fn() },
  session: { fetch: jest.fn() },
  API_URL: '',
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn(), canGoBack: () => false },
  useLocalSearchParams: () => ({}),
}));

// eslint-disable-next-line import/first -- load components after mocks
import { ParentWeeklyReportPanel } from '@/features/parent/academics/ParentWeeklyReportPanel';
// eslint-disable-next-line import/first -- load components after mocks
import { InstitutionIntelligencePanel } from '@/features/school/academics/InstitutionIntelligencePanel';
// eslint-disable-next-line import/first -- load components after mocks
import { TeacherSupportCasePanel } from '@/features/teacher/learners/TeacherSupportCasePanel';
// eslint-disable-next-line import/first -- load components after mocks
import { MasteryIntelligenceSection } from './MasteryIntelligenceSection';

const clients: QueryClient[] = [];

afterEach(() => {
  for (const qc of clients) qc.clear();
  clients.length = 0;
});

function renderWithProviders(ui: ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  clients.push(qc);
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1200 }}>
        {ui}
      </ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('Collaborative Academic Intelligence E2E UI Flows', () => {
  test('Learner Mastery Intelligence renders separate indicators, clickable matrix, heatmap toggle, and calculation drawer', async () => {
    await renderWithProviders(<MasteryIntelligenceSection />);

    // Separate indicators
    expect(await screen.findByText('Academic Mastery')).toBeTruthy();
    expect(screen.getByText('Assessment Evidence')).toBeTruthy();
    expect(screen.getByText('Examination Readiness')).toBeTruthy();
    expect(screen.getByText('Learning Engagement')).toBeTruthy();
    expect(screen.getByText('2 awaiting marking')).toBeTruthy();

    // Subject Mastery Matrix & clickable drill-down
    expect(screen.getByText('Subject Mastery Matrix')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Physics exercises 60%'));
    expect(await screen.findByText('Physics · Mastery Evidence')).toBeTruthy();
    expect(screen.getByText(/Practical competency unverified/i)).toBeTruthy();

    // Accessible Table heatmap toggle
    await fireEvent.press(screen.getByText('Accessible Table'));
    expect(screen.getAllByText('Linear & Non-Linear Motion').length).toBeGreaterThanOrEqual(2);

    // Explainable calculation drawer + Learning Engagement separation
    const howBtns = screen.getAllByText('How Calculated');
    await fireEvent.press(howBtns[0]);
    expect(await screen.findByText('How Your Mastery Is Calculated')).toBeTruthy();
    expect(screen.getByText('Learning Engagement (Separate from Mastery)')).toBeTruthy();
  });

  test('Teacher Support Case displays Effort vs Mastery evidence and publishes structured intervention', async () => {
    await renderWithProviders(<TeacherSupportCasePanel />);

    expect(await screen.findByText('Daniel Okello · Motion & Calculations')).toBeTruthy();
    expect(screen.getByText('48%')).toBeTruthy();
    expect(screen.getByText('6h 20m')).toBeTruthy();
    expect(screen.getByText('2/5')).toBeTruthy();

    await fireEvent.press(screen.getByText('Create Intervention'));
    expect(await screen.findByText(/an independent reassessment is required/i)).toBeTruthy();
    await fireEvent.press(screen.getByText('Publish Intervention'));
    expect(await screen.findByText('Intervention Assigned')).toBeTruthy();
  });

  test('Parent Weekly Report displays achievements, growth delta, privacy notice, and private Send Encouragement', async () => {
    await renderWithProviders(<ParentWeeklyReportPanel />);

    expect(await screen.findByText('Daniel’s Week in Learning')).toBeTruthy();
    expect(screen.getByText(/66% → 71% \(\+5 pts\)/)).toBeTruthy();
    expect(screen.getByText(/Excludes private reading notes/i)).toBeTruthy();

    await fireEvent.press(screen.getByText('Send Encouragement'));
    expect(await screen.findByText(/never shared publicly/i)).toBeTruthy();
    await fireEvent.press(screen.getByText('Send Private Message'));
    expect(await screen.findByText('Encouragement Sent')).toBeTruthy();
  });

  test('Institution Intelligence Centre renders denominators, coverage, and independent learner exclusion', async () => {
    await renderWithProviders(<InstitutionIntelligencePanel />);

    expect(await screen.findByText('School Mastery, Coverage & Intervention Oversight')).toBeTruthy();
    expect(screen.getByText('Independent Learners Excluded')).toBeTruthy();
    expect(screen.getByText('64/68')).toBeTruthy();
    expect(screen.getByText(/independent Maple learners are never included/i)).toBeTruthy();
  });
});
