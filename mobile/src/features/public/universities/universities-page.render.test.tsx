/**
 * A real build of /universities and /universities/:slug draws the directory on the institutions Maple
 * published, says plainly when none are published yet, and offers to try again when they don't load.
 * Saving an institution or program isn't kept anywhere yet, so a real build doesn't offer it.
 */
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import UniversityScreen from '@/app/universities/[slug]';
import UniversitiesScreen from '@/app/universities/index';
import { directoryFromApi } from '@/features/learner/careers/compass-data';

import { labelsMissingTheirWords } from '../../../../test/label-in-name';

import type { UniversitiesState } from './universities-api';

let mockState: UniversitiesState = { status: 'loading' };
let mockParams: { slug: string; view?: string } = { slug: 'kampala-lakes-university' };

jest.mock('./universities-api', () => ({ useUniversities: () => mockState }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('@/lib/auth/auth-context', () => ({ ...jest.requireActual('@/lib/auth/auth-context'), useAuth: () => ({ status: 'signedOut' }) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/universities',
  useLocalSearchParams: () => mockParams,
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const published = directoryFromApi(
  {
    directory_hero: null,
    universities: [
      {
        id: 'kampala-lakes-university',
        name: 'Kampala Lakes University',
        type: 'University',
        ownership: 'Private',
        students: 18400,
        faculties: 7,
        town: 'Kampala',
        photo: null,
        crest: null,
        about: 'Health sciences and engineering.',
        campuses: ['Main campus, Kampala'],
        facilities: ['Library'],
        verification: { status: 'verified', source: 'NCHE recognised institutions directory', on: '2026-06-10' },
      },
    ],
    programs: [
      {
        id: 'klu-bns',
        university_id: 'kampala-lakes-university',
        title: 'Bachelor of Nursing Science',
        award: 'Bachelor',
        faculty: 'Health Sciences',
        campus: 'Main campus, Kampala',
        years: '4 years',
        mode: 'Full-time',
        essentials: ['Biology'],
        minimum: 'Two principal passes at UACE',
        fees_minor: 210_000_000,
        currency: 'UGX',
        accreditation: { status: 'accredited', verified_on: '2026-03-01', evidence: 'NCHE program accreditation' },
        deadline: '2099-02-28',
        scholarship_ids: [],
      },
    ],
    scholarships: [],
    events: [],
  },
  'https://api.example.test',
);

const draw = (screenEl: React.ReactElement) =>
  render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>{screenEl}</SafeAreaProvider>);

describe('the University & Programs Directory on a real build', () => {
  it('draws the institutions Maple published, without a save it cannot keep', async () => {
    mockState = { status: 'ready', cc: published };
    await draw(<UniversitiesScreen />);
    expect(screen.getAllByText('Kampala Lakes University').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Save / })).toBeNull();
  });

  it('opens an institution’s profile with its programs, without a save', async () => {
    mockState = { status: 'ready', cc: published };
    await draw(<UniversityScreen />);
    expect(screen.getAllByText('Kampala Lakes University').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  });

  it('lists an institution’s programs by their own words, with no subject fit for a visitor whose subjects it doesn’t know', async () => {
    mockState = { status: 'ready', cc: published };
    mockParams = { slug: 'kampala-lakes-university', view: 'programs' };
    await draw(<UniversityScreen />);
    expect(screen.getByRole('button', { name: /^Bachelor of Nursing Science.*Apply by/s })).toBeTruthy();
    expect(screen.queryByText(/^Needs /)).toBeNull();
    expect(labelsMissingTheirWords()).toEqual([]);
    mockParams = { slug: 'kampala-lakes-university' };
  });

  it('says so when Maple has not published the directory yet', async () => {
    mockState = { status: 'unpublished' };
    await draw(<UniversitiesScreen />);
    expect(screen.getByText('The directory isn’t published yet')).toBeTruthy();
  });

  it('offers to try again when the directory doesn’t load', async () => {
    mockState = { status: 'failed', retry: jest.fn() };
    await draw(<UniversityScreen />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
