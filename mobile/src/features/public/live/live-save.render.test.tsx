/** The heart on a live class page saves it: on the API's saved list when the page gives one, else for the visit. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { liveSession } from '@/mock/public';

import { LivePhone } from './LivePhone';
import { LiveSaveContext } from './live-save';

const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const phone = (children: ReactNode) => <SafeAreaProvider initialMetrics={frame}>{children}</SafeAreaProvider>;

describe('the heart on a live class page', () => {
  it('shows the saved state the page is given and asks it to change', async () => {
    const toggle = jest.fn();
    await render(
      phone(
        <LiveSaveContext.Provider value={{ saved: true, toggle }}>
          <LivePhone s={liveSession} />
        </LiveSaveContext.Provider>,
      ),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Remove from saved' }));
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('keeps the heart for the visit where no saved list is given', async () => {
    await render(phone(<LivePhone s={liveSession} />));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('button', { name: 'Remove from saved' })).toBeTruthy();
  });
});
