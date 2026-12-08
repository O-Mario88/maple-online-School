/**
 * The Career Compass's coloured tiles (the counsellor tab's "How can we help" row) are read by the words
 * they show, so a voice-control user can say what they see (WCAG 2.5.3 Label in Name).
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ColorTiles } from './CompassCards';

describe('the Career Compass tiles', () => {
  it('names each tile by its title and line, with no label of its own', async () => {
    const onPress = jest.fn();
    await render(
      <ColorTiles items={[{ key: 'careers', title: 'Explore Careers', sub: 'Discover and compare career options', icon: 'cap', tint: '#EEF4FF', color: '#2D4A6E', onPress }]} />,
    );
    const tile = screen.getByRole('button');
    expect(tile.props.accessibilityLabel).toBeUndefined();
    expect(screen.getByText('Explore Careers')).toBeTruthy();
    expect(screen.getByText('Discover and compare career options')).toBeTruthy();
    await fireEvent.press(tile);
    expect(onPress).toHaveBeenCalled();
  });
});
