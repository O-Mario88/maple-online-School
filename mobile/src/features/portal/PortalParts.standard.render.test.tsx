/**
 * The portal card (school admin, parent, teacher and Command pages) is the Accounting page's card, the design
 * standard (Edwin, 23 Dec 2026): white, 16 corners, a 1px line, 16 of padding and no shadow. It had 20 of padding,
 * which Accounting overrode on each of its cards.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { Card } from './PortalParts';
import { LINE, WHITE } from './tokens';

describe('the portal card', () => {
  it("is drawn like an Accounting card: 16 corners, a 1px line, 16 of padding and no shadow", async () => {
    await render(
      <Card>
        <Text>Recent Journal Entries</Text>
      </Card>,
    );
    const card = StyleSheet.flatten((screen.toJSON() as unknown as { props: { style: never } }).props.style) as Record<string, unknown>;
    expect(card).toMatchObject({ padding: 16, borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE });
    expect(card.boxShadow).toBeUndefined();
    expect(card.shadowOpacity).toBeUndefined();
  });

  it('keeps a padding a page gives it', async () => {
    await render(
      <Card style={{ padding: 0 }}>
        <Text>Table</Text>
      </Card>,
    );
    const card = StyleSheet.flatten((screen.toJSON() as unknown as { props: { style: never } }).props.style) as Record<string, unknown>;
    expect(card.padding).toBe(0);
  });
});
