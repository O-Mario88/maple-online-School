/** A full-screen pop-up in a browser keeps clear of the notch and the home bar alone, however far it has slid in. */
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WindowArea } from './WindowArea.web';

jest.unmock('react-native-safe-area-context');

function Foot() {
  const { top, bottom } = useSafeAreaInsets();
  return <Text>{`top ${top}, bottom ${bottom}`}</Text>;
}

it('takes the insets of the window, not of where the pop-up stands', async () => {
  const given: Record<string, string> = { 'padding-top': '47px', 'padding-bottom': '34px' };
  const probe = { style: { setProperty: jest.fn() }, remove: jest.fn() };
  const before = { document: globalThis.document, window: globalThis.window };
  Object.assign(globalThis, {
    document: { createElement: () => probe, body: { appendChild: jest.fn() } },
    window: Object.assign(Object.create(before.window ?? null), { addEventListener: jest.fn(), removeEventListener: jest.fn(), getComputedStyle: () => ({ getPropertyValue: (name: string) => given[name] ?? '' }) }),
  });
  try {
    const view = await render(
      <WindowArea>
        <Foot />
      </WindowArea>,
    );
    expect(screen.getByText('top 47, bottom 34')).toBeTruthy();
    expect(probe.style.setProperty).toHaveBeenCalledWith('padding-bottom', 'env(safe-area-inset-bottom)');
    await view.unmount();
  } finally {
    Object.assign(globalThis, before);
  }
});
