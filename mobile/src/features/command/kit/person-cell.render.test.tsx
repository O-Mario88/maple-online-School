import { render, screen } from '@testing-library/react-native';

import { PersonCell } from './CmdParts';

describe('PersonCell', () => {
  it('reads the name and not the initials drawn in place of a photo', async () => {
    await render(<PersonCell name="Esther Onboarding" sub="Uganda • Mathematics" />);
    expect(screen.getByText('Esther Onboarding')).toBeOnTheScreen();
    expect(screen.queryByText('EO')).toBeNull();
    expect(screen.getByText('EO', { includeHiddenElements: true })).toBeTruthy();
  });
});
