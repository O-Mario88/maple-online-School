/** Subjects and filters opens as a small box in the middle of the page, like every pop-up drawer (Edwin, 25 Dec 2026). */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';

import type { Hub, ShelfState } from '../useShelf';
import { FilterSheet } from './FilterSheet';

const hub = {
  filters: { types: [['Textbook', 12]], languages: ['English'], publishers: ['Maple Editions'] },
} as unknown as Hub;

const shelf = {
  types: [],
  languages: [],
  publishers: [],
  reset: jest.fn(),
  allTypes: jest.fn(),
  toggleType: jest.fn(),
  toggleLanguage: jest.fn(),
  togglePublisher: jest.fn(),
} as unknown as ShelfState;

const styleOf = (id: string) => StyleSheet.flatten<ViewStyle>(screen.getByTestId(id).props.style) ?? {};

describe('the Subjects and filters box', () => {
  const onClose = jest.fn();

  beforeEach(async () => {
    onClose.mockClear();
    await render(<FilterSheet hub={hub} s={shelf} open onClose={onClose} showing={12} />);
  });

  test('sits in the middle and is only as tall as what it holds', () => {
    expect(styleOf('filters-page')).toMatchObject({ alignItems: 'center', justifyContent: 'center' });
    const box = styleOf('filters-box');
    expect(box.height).toBeUndefined();
    expect(box.maxHeight).toBe('80%');
    expect(box.maxWidth).toBe(480);
  });

  test('closes from its close button, the page behind it and its Show button', async () => {
    await fireEvent.press(screen.getByLabelText('Close filters'));
    await fireEvent.press(screen.getByLabelText('Close this panel', { includeHiddenElements: true }));
    await fireEvent.press(screen.getByText('Show 12 books'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  test('keeps its ticks', async () => {
    await fireEvent.press(screen.getByText('Textbook (12)'));
    expect(shelf.toggleType).toHaveBeenCalledWith('Textbook');
  });
});
