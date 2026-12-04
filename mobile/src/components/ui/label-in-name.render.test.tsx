/**
 * Shared controls are read by the words they show (WCAG 2.5.3 Label in Name): a row is its title and
 * detail, a tab its name and count, with nothing added or reworded, so voice control finds them by
 * what is on screen.
 */
import { render, screen } from '@testing-library/react-native';

import { Tabs } from './controls';
import { Row } from './primitives';

describe('label in name', () => {
  it('reads a row by its title and detail', async () => {
    await render(<Row title="Privacy Policy" detail="What we keep about your family and why" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Privacy Policy What we keep about your family and why' })).toBeTruthy();
  });

  it('reads a tab by its name and count', async () => {
    await render(<Tabs items={[{ key: 'all', label: 'All Messages', count: 2 }, { key: 'unread', label: 'Unread' }]} active="all" onChange={jest.fn()} />);
    expect(screen.getByRole('tab', { name: 'All Messages 2' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Unread' })).toBeTruthy();
  });
});
