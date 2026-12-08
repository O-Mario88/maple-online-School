/**
 * A school with no campus photo shows a soft tile with a building. The tile is a picture named for what is
 * missing, so a screen reader hears it; a name on a plain block with no role is not allowed (axe
 * aria-prohibited-attr).
 */
import { render, screen } from '@testing-library/react-native';

import { Campus } from './SchoolParts';
import type { SchoolCard } from './networkData';

describe('campus photo', () => {
  it('reads a missing photo as a named picture', async () => {
    await render(<Campus c={{ name: 'Greenhill Academy' } as SchoolCard} style={[]} />);
    expect(screen.getByRole('image', { name: 'Greenhill Academy campus photo not added yet' })).toBeTruthy();
  });
});
