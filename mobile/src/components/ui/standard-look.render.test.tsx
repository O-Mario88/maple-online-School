/**
 * The shared page parts follow the school Accounting page, the design standard for every page (Edwin, 23 Dec 2026):
 * a white card with a 1px border and no shadow, a 32 page title on a laptop and 27 on a phone, and grey-blue for
 * secondary text.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { Maple } from '@/constants/maple';
import { Colors, Type } from '@/constants/theme';

import { Stat } from './display';
import { Card } from './primitives';
import { PageHeader, ShellContext } from './screen';

let mockWindowWidth = 390;
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: mockWindowWidth, height: 900, scale: 1, fontScale: 1 }) }));

function styleOf(node: { props: { style?: unknown } }) {
  return StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
}

describe('the shared card', () => {
  it('is drawn like an Accounting card: 1px border, 16 corners, 16 padding, no shadow', async () => {
    await render(
      <Card title="Fee items">
        <Text>Term 3 tuition</Text>
      </Card>,
    );
    const card = styleOf(screen.toJSON() as { props: { style?: unknown } });
    expect(card).toMatchObject({ borderWidth: 1, borderRadius: 16, padding: 16, borderColor: Maple.border, backgroundColor: Maple.surface });
    expect(card.boxShadow).toBeUndefined();
    expect(card.shadowOpacity).toBeUndefined();
    expect(card.elevation).toBeUndefined();
  });
});

describe('a figure tile', () => {
  it('is drawn like an Accounting tile: 14 corners, a 1px border and no shadow', async () => {
    await render(<Stat label="Collected" value="UGX 186M" />);
    const tile = styleOf(screen.toJSON() as { props: { style?: unknown } });
    expect(tile).toMatchObject({ borderWidth: 1, borderRadius: 14 });
    expect(tile.boxShadow).toBeUndefined();
    expect(tile.shadowOpacity).toBeUndefined();
  });
});

describe('the page title', () => {
  const titleStyle = async (wide: boolean) => {
    await render(
      <ShellContext.Provider value={{ inShell: true, wide, contentWidth: wide ? 1200 : 390 }}>
        <PageHeader title="Notifications" subtitle="Invoices and payments" />
      </ShellContext.Provider>,
    );
    return styleOf(screen.getByRole('header', { name: 'Notifications' }));
  };

  it('is 32 bold navy on a laptop', async () => {
    expect(await titleStyle(true)).toMatchObject({ fontSize: 32, fontWeight: '700', color: Maple.navy });
  });

  it('is 27 bold navy on a phone', async () => {
    expect(await titleStyle(false)).toMatchObject({ fontSize: 27, fontWeight: '700', color: Maple.navy });
  });

  // A public page has no sidebar or tab bar around it, so its title follows the window.
  it('follows the window on a page outside the app shell', async () => {
    const outside = async (width: number) => {
      mockWindowWidth = width;
      await render(<PageHeader title="Check a certificate" />);
      return styleOf(screen.getByRole('header', { name: 'Check a certificate' }));
    };
    expect(await outside(1536)).toMatchObject({ fontSize: 32 });
    expect(await outside(390)).toMatchObject({ fontSize: 27 });
  });
});

describe('secondary text', () => {
  it('is the grey-blue the Accounting page uses for labels', () => {
    expect(Colors.light.textSecondary).toBe(Maple.secondary);
  });
});

describe('row and paragraph text', () => {
  it('is 15, the largest body text the Accounting page uses, with a row title in the same size', () => {
    expect(Type.body).toMatchObject({ fontSize: 15, lineHeight: 22 });
    expect(Type.bodyStrong).toMatchObject({ fontSize: 15, lineHeight: 22, fontWeight: '600' });
  });
});
