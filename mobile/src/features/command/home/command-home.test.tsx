import { fireEvent, render, screen } from '@testing-library/react-native';

import { commandHomeFromApi, type CommandHomeSources } from './command-home-data';
import { LiveCommandHome } from './LiveCommandHome';

const mockNavigate = jest.fn();

jest.mock('expo-router', () => ({
  router: { navigate: (...a: unknown[]) => mockNavigate(...a), push: jest.fn() },
}));

const mockOverview = jest.fn();
const mockTrust = jest.fn();
const mockInstitutions = jest.fn();
const mockOps = jest.fn();

jest.mock('@/features/command/overview/overview-api', () => ({
  useMapleOverview: () => mockOverview(),
}));
jest.mock('@/features/command/trust-hub/trust-hub-api', () => ({
  useTrustHubPage: () => mockTrust(),
}));
jest.mock('@/features/command/institutions/institutions-api', () => ({
  useInstitutionsPage: () => mockInstitutions(),
}));
jest.mock('@/features/command/ops/ops-api', () => ({
  useOpsPage: () => mockOps(),
}));

const SAMPLE_SOURCES: CommandHomeSources = {
  overview: {
    north_star: [
      { label: 'Zero-Signup Conversion', value: '42.8%', delta: '12%', from: 'From 38.2%' },
      { label: 'Day-1 Retention', value: '78.6%', delta: '5%', from: 'From 74.9%' },
    ],
  },
  trust: {
    cases: [
      { ref: 'SG-001', tab: 'Safeguarding', title: 'Message flagged in S2 Biology squad', ai: 'Escalated to safeguarding officer', signal: 'Keyword match', risk: 'High', status: 'Open' },
      { ref: 'CP-002', tab: 'Copyright', title: 'UACE Physics notes', ai: 'Possible publisher match', signal: 'Hash match', risk: 'Medium', status: 'Open' },
      { ref: 'AP-003', tab: 'Appeals', title: 'Closed appeal', ai: 'Resolved', signal: 'Done', risk: 'Low', status: 'Resolved' },
    ],
  },
  institutions: {
    schools: [
      { reference: 'sc-1', name: 'Green Valley Academy', teachers: 8, students: 420, stage: 'Active Tenant' },
      { reference: 'sc-2', name: 'Gulu High School', teachers: 14, students: 610, stage: 'Contract' },
    ],
  },
  ops: {
    totals: { rooms: 1248, participants: 18320, processed: 24810 },
    readings: { rtt_ms: 86, error_rate: 0.12, loss: 0.4, jobs_pending: 312, jobs_failed: 0, pg_active: 12, pg_max: 20, pg_query_ms: 1.2 },
  },
};

describe('commandHomeFromApi', () => {
  it('maps overview, open trust cases, school pipeline and ops health from Go API payloads', () => {
    const view = commandHomeFromApi(SAMPLE_SOURCES);
    expect(view.northStar).toHaveLength(2);
    expect(view.northStar[0]).toEqual({ label: 'Zero-Signup Conversion', value: '42.8%', delta: '+12% · From 38.2%' });
    // Excludes resolved cases and puts high risk first
    expect(view.trustQueue).toHaveLength(2);
    expect(view.trustQueue[0].priority).toBe('high');
    expect(view.trustQueue[0].kind).toBe('Safeguarding');
    expect(view.pipeline[0]).toEqual({ school: 'Green Valley Academy', teachersActive: 8, learners: 420, stage: 'Active Tenant' });
    expect(view.ops.map((o) => o.label)).toEqual(['API latency', 'Error rate (24h)', 'Live rooms', 'Job queue', 'Postgres connections']);
    expect(view.ops.every((o) => o.ok)).toBe(true);
  });

  it('flags ops rows as Attention when error rate, failures, or latency exceed thresholds', () => {
    const view = commandHomeFromApi({
      ops: {
        totals: { rooms: 10, participants: 200, processed: 50 },
        readings: { rtt_ms: 420, error_rate: 2.5, loss: 3.1, jobs_pending: 12, jobs_failed: 7, pg_active: 20, pg_max: 20, pg_query_ms: 9.4 },
      },
    });
    expect(view.ops.every((o) => !o.ok)).toBe(true);
  });
});

describe('LiveCommandHome', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockOverview.mockReturnValue({ data: SAMPLE_SOURCES.overview, isPending: false });
    mockTrust.mockReturnValue({ data: SAMPLE_SOURCES.trust, isPending: false });
    mockInstitutions.mockReturnValue({ data: SAMPLE_SOURCES.institutions, isPending: false });
    mockOps.mockReturnValue({ data: SAMPLE_SOURCES.ops, isPending: false });
  });

  it('renders North-Star stats, Trust queue, School pipeline and Ops health and links to each module', async () => {
    await render(<LiveCommandHome />);
    expect(screen.getByText('Zero-Signup Conversion')).toBeTruthy();
    expect(screen.getByText('42.8%')).toBeTruthy();
    expect(screen.getByText('Trust & safety queue')).toBeTruthy();
    expect(screen.getByText('Safeguarding · Message flagged in S2 Biology squad')).toBeTruthy();
    expect(screen.getByText('School adoption pipeline')).toBeTruthy();
    expect(screen.getByText('Green Valley Academy')).toBeTruthy();
    expect(screen.getByText('Platform operations health')).toBeTruthy();
    expect(screen.getByText('API latency')).toBeTruthy();

    await fireEvent.press(screen.getByText('Safeguarding · Message flagged in S2 Biology squad'));
    expect(mockNavigate).toHaveBeenCalledWith('/command/trust');

    await fireEvent.press(screen.getByText('Green Valley Academy'));
    expect(mockNavigate).toHaveBeenCalledWith('/command/institutions');

    await fireEvent.press(screen.getByText('API latency'));
    expect(mockNavigate).toHaveBeenCalledWith('/command/ops');
  });
});
