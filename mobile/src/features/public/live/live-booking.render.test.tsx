/**
 * The live event's seat counter and the store badges every public footer draws, as axe reads them on the built
 * page: the counter's words meet 4.5:1 on their tint, and a badge is named by the words it shows.
 */
import { render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { StoreButtons } from '@/features/public/StoreButtons';
import { Maple } from '@/constants/maple';
import { contrast } from '@/lib/design-system/color';

import { LiveBooking, type Session } from './LiveBooking';

const DAY_MS = 24 * 60 * 60 * 1000;
const AA = 4.5;

const session = {
  startUTC: Date.now() + DAY_MS,
  minutes: 90,
  booked: 25,
  capacity: 100,
  priceUGX: 50_000,
  wasUGX: 50_000,
  access: 'Replay for 30 days',
  perks: [],
  title: { lead: 'P7 Maths', accent: 'Revision' },
  where: { title: 'Online', detail: 'Live classroom' },
  teacher: { name: 'Mr. Kato' },
} as unknown as Session;

describe('the seat counter and the store badges', () => {
  it("draws the seats left in a red that meets 4.5:1 on the counter's tint", async () => {
    await render(<LiveBooking s={session} />);
    const words = screen.getByText('75 seats left');
    const color = StyleSheet.flatten(words.props.style).color as string;
    expect(contrast(color, Maple.errorSoft)).toBeGreaterThanOrEqual(AA);
  });

  it('names each store badge by the words it shows', async () => {
    await render(<StoreButtons />);
    for (const link of screen.getAllByRole('link')) {
      expect(link.props.accessibilityLabel).toBeUndefined();
      expect(within(link).queryAllByText(/\S/).length).toBeGreaterThan(0);
    }
  });
});
