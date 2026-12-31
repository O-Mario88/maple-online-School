/**
 * On a phone the app's top bar covers the notch and tells the page under it that no space is left to keep there. The
 * page listens: it kept the space again, an empty strip as tall as the status bar above every page (iPhone, 25 Dec 2026).
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { Screen, ShellContext } from './screen';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
  usePathname: () => '/inbox',
}));

/** Stands for a native safe-area box, whose size only the phone knows. */
const NATIVE_BOX = -1;
const NOTCH = { top: 62, right: 0, bottom: 34, left: 0 };

/** The space kept on one side by the boxes around the page's words. */
function kept(side: 'paddingTop' | 'paddingBottom', words: string): number[] {
  const found: number[] = [];
  type Node = { type: unknown; props: { style?: unknown; edges?: unknown }; parent: Node | null };
  for (let node = screen.getByText(words) as unknown as Node | null; node; node = node.parent) {
    const style = StyleSheet.flatten(node.props.style as never) as Record<string, unknown> | undefined;
    if (typeof style?.[side] === 'number' && node.props.edges === undefined) found.push(style[side]);
    // A native safe-area box measures the window itself and never hears what the top bar said.
    if (node.props.edges !== undefined) found.push(NATIVE_BOX);
  }
  return found;
}

async function draw(insets: typeof NOTCH, inShell: boolean) {
  await render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <ShellContext.Provider value={{ inShell, wide: false }}>
        <Screen width="wide">
          <Text>Subjects</Text>
        </Screen>
      </ShellContext.Provider>
    </SafeAreaInsetsContext.Provider>,
  );
}

test('under the phone top bar a page keeps no space for the notch', async () => {
  await draw({ ...NOTCH, top: 0 }, true);
  const top = kept('paddingTop', 'Subjects');
  expect(top).not.toContain(NOTCH.top);
  expect(top).not.toContain(NATIVE_BOX);
});

test('a page with nothing above it keeps clear of the notch and the home bar', async () => {
  await draw(NOTCH, false);
  expect(kept('paddingTop', 'Subjects')).toContain(NOTCH.top);
  expect(kept('paddingBottom', 'Subjects')).toContain(NOTCH.bottom);
});
