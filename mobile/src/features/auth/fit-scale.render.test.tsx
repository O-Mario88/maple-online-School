/**
 * The sign-in, sign-up, get-started, claim and consent pages are laid out at a reference size and drawn to fit the
 * window. Their frame says what scale that is, so the page's title is written at the size that comes out as the
 * standard's on screen.
 */
import fs from 'node:fs';
import path from 'node:path';

import { render, screen } from '@testing-library/react-native';
import { StyleSheet, type TextStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PageTitle, ShellContext } from '@/components/ui';

import { FitScale } from './AuthChrome';

jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: 1250, height: 2000 }) }));
jest.mock('@/components/shell/PageScroll', () => ({ PageScroll: ({ children }: { children: React.ReactNode }) => children }));

describe('a page drawn to fit the window', () => {
  it('writes its title at the size that is 32 on screen: laid out 1000 wide in a window 1250 wide, 25.6', async () => {
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1250, height: 2000 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1250 }}>
          <FitScale refWidth={1000} refHeight={1000}>
            <PageTitle>Let’s get you in</PageTitle>
          </FitScale>
        </ShellContext.Provider>
      </SafeAreaProvider>,
    );
    const style = StyleSheet.flatten(screen.getByRole('header', { name: 'Let’s get you in' }).props.style as never) as TextStyle;
    expect(style.fontSize! * 1.25).toBeCloseTo(32, 5);
  });
});

describe('the headline over a sign-in page’s photograph', () => {
  it('writes its second, coloured word in the light blue the sign-in panel uses, so it reads on the dark photograph', () => {
    const app = path.join(__dirname, '../../app');
    for (const page of ['claim-child.tsx', 'qr-login.tsx']) {
      const source = fs.readFileSync(path.join(app, page), 'utf8');
      expect(source).toContain('heroAccent: { color: Maple.blueLine }');
      expect(source).not.toContain('heroAccent: { color: Maple.blue }');
    }
  });
});
