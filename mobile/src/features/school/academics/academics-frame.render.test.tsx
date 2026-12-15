/**
 * The Academics top bar's account chip shows only the admin's initials. It is read by their name (the
 * initials circle is a picture named after them) rather than a label of its own, so voice control and
 * axe's label-in-name check (WCAG 2.5.3) match it to what is on screen.
 */
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { AcademicsFrame } from './AcademicsFrame';

describe('academics frame', () => {
  it('reads the account chip by the admin’s name, with no label of its own', async () => {
    await render(
      <AcademicsFrame nav={[]} active="" school="Kampala Hill School" me={{ name: 'Dr. James Mukasa', notifications: 0 }} progress={40}>
        <Text>Page</Text>
      </AcademicsFrame>,
    );
    const chip = screen.getByTestId('signed-in-person');
    expect(chip.props.accessibilityLabel).toBeUndefined();
    expect(screen.getByRole('image', { name: 'Dr. James Mukasa' })).toBeTruthy();
  });
});
