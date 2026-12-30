/**
 * What the library says when it can't load (Edwin's audit, P2: offline and cross-device): a learner on a dropped
 * connection is told so plainly and can try again, and learns their place in every book is kept in their account.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { connectionLost, LibraryStatus } from './live';

describe('connectionLost', () => {
  test('a browser that says it is offline, or a request that never reached the server, is a lost connection', () => {
    expect(connectionLost(new Error('Could not load the library.'), false)).toBe(true);
    expect(connectionLost(new TypeError('Network request failed'), true)).toBe(true);
    expect(connectionLost(new TypeError('Failed to fetch'), undefined)).toBe(true);
    expect(connectionLost(new TypeError('Load failed'), undefined)).toBe(true);
  });

  test('an answer from the server, or no error, is not', () => {
    expect(connectionLost(new Error('You do not have access to this library.'), true)).toBe(false);
    expect(connectionLost(null, false)).toBe(false);
  });
});

describe('LibraryStatus', () => {
  test('offline, it says so, keeps the learner’s place in mind and tries again', async () => {
    const retry = jest.fn();
    await render(<LibraryStatus pending={false} error={new TypeError('Network request failed')} onRetry={retry} />);
    expect(screen.getByText('You’re offline')).toBeTruthy();
    expect(screen.getByText('Connect to the internet to open the library. Your place in every book is kept in your account, so you can carry on from any device.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test('another failure shows the server’s message and can be tried again', async () => {
    const retry = jest.fn();
    await render(<LibraryStatus pending={false} error={new Error('The library is not available right now.')} onRetry={retry} />);
    expect(screen.getByText('The library is not available right now.')).toBeTruthy();
    expect(screen.queryByText('You’re offline')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test('while loading there is nothing to retry', async () => {
    await render(<LibraryStatus pending error={null} onRetry={jest.fn()} />);
    expect(screen.getByLabelText('Loading the library')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
