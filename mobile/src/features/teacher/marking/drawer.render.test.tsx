/** Every pop-up of the teacher's forms, squads and marking is one small box in the middle of the page (Edwin, 25 Dec 2026). */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text, type ViewStyle } from 'react-native';

import { Drawer } from './marking-parts';

let mockWidth = 1440;
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: mockWidth, height: 900, scale: 1, fontScale: 1 }) }));

const styleOf = (id: string) => StyleSheet.flatten<ViewStyle>(screen.getByTestId(id).props.style) ?? {};

describe.each([1440, 768, 390])('a drawer on a page %i wide', (width) => {
  beforeEach(async () => {
    mockWidth = width;
    await render(
      <Drawer visible title="Suggested prompts" onClose={onClose} footer={<Text>Done</Text>}>
        <Text>What information is missing?</Text>
      </Drawer>,
    );
  });
  const onClose = jest.fn();

  test('sits in the middle and is only as tall as what it holds', () => {
    expect(styleOf('drawer-page')).toMatchObject({ alignItems: 'center', justifyContent: 'center' });
    const box = styleOf('drawer-box');
    expect(box.height).toBeUndefined();
    expect(box.maxHeight).toBe('80%');
    expect(box.maxWidth).toBe(480);
  });

  test('closes from the page behind it', async () => {
    onClose.mockClear();
    await fireEvent.press(screen.getByLabelText('Close this panel', { includeHiddenElements: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
