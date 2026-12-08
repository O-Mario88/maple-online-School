/**
 * Maple Command's curriculum card counts what the API holds: the programme's levels and classes, Maple-wide library
 * items waiting for review, and content tasks still open. It claims nothing while those load and calls nothing NCDC's.
 */
import { render, screen } from '@testing-library/react-native';

import { CommandCurriculumCard } from './CommandCurriculumCard';

let mockLoaded = true;
function mockAnswer(data: unknown) {
  return mockLoaded ? { data, isPending: false, isError: false, error: null } : { data: undefined, isPending: true, isError: false, error: null };
}

jest.mock('@/lib/curriculum/queries', () => ({
  useProgramme: () =>
    mockAnswer({ tracks: [{ levels: [{ classes: [1, 2, 3, 4] }, { classes: [5, 6] }] }] }),
}));
jest.mock('@/lib/library/queries', () => ({
  useReviewQueue: () => mockAnswer({ items: [{ visibility_scope: 'global' }, { visibility_scope: 'institution' }] }),
}));
jest.mock('@/lib/curriculum/content-queries', () => ({
  useContentTasks: () => mockAnswer([{ stage: 'assigned' }, { stage: 'in_review' }, { stage: 'published' }]),
}));

describe('Maple Command’s curriculum card', () => {
  beforeEach(() => {
    mockLoaded = true;
  });

  it('counts the programme, the Maple-wide reviews and the open content tasks', async () => {
    await render(<CommandCurriculumCard />);
    expect(screen.getByText(/2 levels · 6 classes/)).toBeTruthy();
    expect(screen.getByText('1 waiting')).toBeTruthy();
    expect(screen.getByText('2 open')).toBeTruthy();
    expect(screen.queryByText(/NCDC/)).toBeNull();
  });

  it('claims nothing while the counts load', async () => {
    mockLoaded = false;
    await render(<CommandCurriculumCard />);
    expect(screen.queryByText('Clear')).toBeNull();
    expect(screen.queryByText(/0 levels/)).toBeNull();
  });
});
