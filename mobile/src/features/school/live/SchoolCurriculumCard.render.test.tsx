/**
 * The school leader's curriculum card counts what the API holds for their school: schemes waiting for approval,
 * library items waiting for review, classes with their subjects set, and learner arrangements. It claims nothing
 * while those load, and names no curriculum the API did not.
 */
import { render, screen } from '@testing-library/react-native';

import type { Me } from '@/lib/api/client';

import { SchoolCurriculumCard } from './SchoolCurriculumCard';

let mockLoaded = true;
const mockAsked = { schemes: false, reviews: false };
const answer = (data: unknown) => () =>
  mockLoaded ? { data, isPending: false, isError: false, error: null } : { data: undefined, isPending: true, isError: false, error: null };

jest.mock('@/lib/curriculum/schemes-queries', () => ({
  useSchemes: (enabled: boolean) => {
    mockAsked.schemes = enabled;
    return mockAnswer({ schemes: [{ school_id: 5, status: 'submitted' }, { school_id: 5, status: 'approved' }, { school_id: 9, status: 'submitted' }] })();
  },
}));
jest.mock('@/lib/library/queries', () => ({
  useReviewQueue: (enabled: boolean) => {
    mockAsked.reviews = enabled;
    return mockAnswer({ items: [{ owner_institution: 5 }, { owner_institution: 9 }], reviewed_libraries: [5] })();
  },
}));
jest.mock('@/lib/school/offerings-queries', () => ({
  useSchoolOfferings: () => mockAnswer({ classes: [{ set: true }, { set: false }, { set: true }] })(),
}));
jest.mock('@/lib/school/accommodations-queries', () => ({
  useSchoolAccommodations: () => mockAnswer({ accommodations: [{ withdrawn_at: null }, { withdrawn_at: '2026-11-01T00:00:00Z' }] })(),
}));

function mockAnswer(data: unknown) {
  return answer(data);
}

const leader = { memberships: [{ role: 'headteacher', status: 'active', institution_id: 5, institution_name: 'Kampala Hill School' }] } as unknown as Me;

describe('the school leader’s curriculum card', () => {
  beforeEach(() => {
    mockLoaded = true;
  });

  it('counts the school’s own schemes, reviews, classes and arrangements', async () => {
    await render(<SchoolCurriculumCard user={leader} />);
    expect(screen.getByText('1 waiting')).toBeTruthy();
    expect(screen.getByText(/1 item waiting for review/)).toBeTruthy();
    expect(screen.getByText(/2 of 3 classes have their subjects set/)).toBeTruthy();
    expect(screen.getByText('1 active')).toBeTruthy();
    expect(screen.queryByText(/NCDC/)).toBeNull();
  });

  it('says a school has no schemes yet rather than that they are up to date', async () => {
    await render(<SchoolCurriculumCard user={{ memberships: [{ role: 'headteacher', status: 'active', institution_id: 7, institution_name: 'New School' }] } as unknown as Me} />);
    expect(screen.getByText('No schemes of work written yet')).toBeTruthy();
    expect(screen.queryByText('Up to date')).toBeNull();
  });

  it('claims nothing while the counts load', async () => {
    mockLoaded = false;
    await render(<SchoolCurriculumCard user={leader} />);
    expect(screen.queryByText('Up to date')).toBeNull();
    expect(screen.queryByText(/\d+ of \d+ classes/)).toBeNull();
  });

  // Audit finding F-011: the API refuses an exam officer the schemes and the review queue, and the whole card failed.
  it('asks an exam officer’s school only for what the role may read', async () => {
    await render(<SchoolCurriculumCard user={{ memberships: [{ ...leader.memberships[0], role: 'exam_officer' }] } as unknown as Me} />);
    expect(mockAsked).toEqual({ schemes: false, reviews: false });
    expect(screen.getByText(/2 of 3 classes have their subjects set/)).toBeTruthy();
    expect(screen.queryByText('Schemes of work')).toBeNull();
    expect(screen.queryByText('Library review')).toBeNull();
  });
});
