/**
 * What an accessibility scan of the real Academic Structure page reported, held here part by part: a tile's and a
 * row's spoken name left out words the page shows, the top grade's badge was white on a green too light to read,
 * and a table with nothing to press in it could not be reached to scroll it from the keyboard.
 */
import { render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Maple } from '@/constants/maple';

import { BandBadge, Grid, Tiles } from './StructureParts';
import type { Tile } from './structure';

const TILE = { key: 'campuses', tab: 'calendar', label: 'Campuses', count: 2, caption: 'Main & Annex · Active', icon: 'home' } as unknown as Tile;
const COLUMNS = [{ title: 'Activity' }, { title: 'Kind' }];

describe('the Academic Structure page’s parts', () => {
  it('leaves a tile to be named by the three lines it shows', async () => {
    await render(<Tiles tiles={[TILE]} tab="calendar" onOpen={jest.fn()} columns={7} />);
    const tile = screen.getByRole('button');
    expect(tile.props.accessibilityLabel).toBeUndefined();
    expect(within(tile).getByText('Campuses')).toBeTruthy();
    expect(within(tile).getByText('2')).toBeTruthy();
    expect(within(tile).getByText('Main & Annex · Active')).toBeTruthy();
  });

  it('leaves a row its own words for a name and says what pressing it does as a hint', async () => {
    await render(<Grid columns={COLUMNS} rows={[{ key: '1', cells: ['Debate', 'Club'], onPress: jest.fn(), hint: 'Debate. Open to change it' }]} empty="None" />);
    expect(screen.getByHintText('Debate. Open to change it')).toBeTruthy();
    expect(screen.queryByLabelText('Debate. Open to change it')).toBeNull();
  });

  it('writes the top grade on a green dark enough for white words', async () => {
    await render(<BandBadge label="A+" index={0} />);
    expect(StyleSheet.flatten(screen.getByText('A+').parent?.props.style as never)).toMatchObject({ backgroundColor: Maple.successText });
  });

  it('lets the keyboard reach a table that has nothing to press, and not one whose rows can be pressed', async () => {
    const { rerender } = await render(<Grid columns={COLUMNS} rows={[{ key: '1', cells: ['Debate', 'Club'] }]} empty="None" />);
    expect(screen.getByTestId('grid-scroll').props.tabIndex).toBe(0);
    await rerender(<Grid columns={COLUMNS} rows={[{ key: '1', cells: ['Debate', 'Club'], onPress: jest.fn(), hint: 'Open' }]} empty="None" />);
    expect(screen.getByTestId('grid-scroll').props.tabIndex).toBeUndefined();
  });

  it('on a phone gives a column one width in every row, whatever its words', async () => {
    await render(<Grid columns={COLUMNS} rows={[{ key: '1', cells: ['Debate', 'Club'] }]} empty="None" />);
    for (const words of ['Kind', 'Club']) expect(StyleSheet.flatten(screen.getByText(words).parent?.props.style as never)).toMatchObject({ width: 0, flexBasis: 0, flexGrow: 1 });
  });
});
