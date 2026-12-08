/**
 * A real build of /schools/pricing draws the design on the plans Maple published, says plainly when no
 * plans are published yet, and offers to try again when they don't load. It never shows the sample's
 * prices.
 */
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import InstitutionPricingScreen from '@/app/schools/pricing';
import { comparison, institutionPricing, planCards, planVersions } from '@/mock/institution-plans';

import type { SchoolsPricingState } from './schools-api';

let mockState: SchoolsPricingState = { status: 'loading' };

jest.mock('./schools-api', () => ({ useSchoolsPricing: () => mockState }));
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => '/schools/pricing',
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const published = {
  institutionPricing: { ...institutionPricing, title: 'Plans Maple published' },
  planCards,
  planVersions: planVersions.map((v) => (v.planId === 'growth' ? { ...v, name: 'Maple Growth Published' } : v)),
  comparison,
};

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <InstitutionPricingScreen />
    </SafeAreaProvider>,
  );

describe('the schools’ plans and pricing page on a real build', () => {
  it('draws the plans Maple published', async () => {
    mockState = { status: 'ready', page: published };
    await draw();
    expect(screen.getByRole('header', { name: 'Plans Maple published' })).toBeTruthy();
    expect(screen.getAllByText('Maple Growth Published').length).toBeGreaterThan(0);
  });

  it('says so when Maple has not published school plans yet', async () => {
    mockState = { status: 'unpublished' };
    await draw();
    expect(screen.getByText('School plans aren’t published yet')).toBeTruthy();
    expect(screen.queryByText(/UGX/)).toBeNull();
  });

  it('offers to try again when the plans don’t load', async () => {
    const retry = jest.fn();
    mockState = { status: 'failed', retry };
    await draw();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
