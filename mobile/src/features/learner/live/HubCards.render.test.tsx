/**
 * The live hub's join buttons are read by the words they show first (WCAG 2.5.3 Label in Name), so
 * voice control finds "Join Now" by saying it; the bootcamp's name comes after.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { BootcampRow } from './HubCards';
import type { Hub, HubState } from './useLiveHub';

type Camp = Hub['bootcamps'][number];

const camp = {
  slug: 'uce-maths',
  title: 'UCE Mathematics Exam Prep',
  status: 'Ongoing',
  done: 8,
  total: 12,
  starts: '',
  meta: '',
  icon: 1,
} as unknown as Camp;

describe('a bootcamp in progress', () => {
  it('reads Join Now first, then the bootcamp, and joins it', async () => {
    const joinCamp = jest.fn();
    await render(<BootcampRow b={camp} s={{ joinCamp } as unknown as HubState} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Join Now: UCE Mathematics Exam Prep' }));
    expect(joinCamp).toHaveBeenCalledWith(camp);
  });
});
