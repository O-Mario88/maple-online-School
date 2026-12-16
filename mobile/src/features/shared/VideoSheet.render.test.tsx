/**
 * The video sheet's player loads only when a video is opened (its own script on the web), so the
 * public pages that offer a video keep the player off their first load. Opened, it plays as before.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { VideoSheet } from './VideoSheet';

describe('VideoSheet', () => {
  it('shows nothing while closed', async () => {
    await render(<VideoSheet visible={false} title="Our story" onClose={jest.fn()} />);

    expect(screen.queryByRole('button', { name: 'Close video' })).toBeNull();
  });

  it('opens the player with its title, play buttons and close button', async () => {
    const onClose = jest.fn();
    await render(<VideoSheet visible title="Our story" seconds={90} onClose={onClose} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Close video' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Our story')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Play' }).length).toBeGreaterThan(0);
  });
});
