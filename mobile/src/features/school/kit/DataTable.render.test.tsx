/**
 * A table column that takes a share of the width can name the least it needs. In a card too narrow for every column
 * the table then keeps its columns and scrolls sideways, where a name column used to be squeezed to a letter or two.
 * A table whose columns name no minimum is drawn exactly as before.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { type Column, DataTable, tableMinWidth } from './AdminKit';

interface Row {
  id: string;
  name: string;
}

const rows: readonly Row[] = [{ id: 'a', name: 'Amina Kato' }];
const text = (r: Row) => <Text>{r.name}</Text>;
const fixed: readonly Column<Row>[] = [
  { label: 'Name', flex: 1, render: text },
  { label: 'Dept', width: 140, render: text },
  { label: 'Net', width: 86, render: text },
];
const withMin: readonly Column<Row>[] = [{ label: 'Name', flex: 1, minWidth: 150, render: text }, ...fixed.slice(1)];

describe('the least width a table needs', () => {
  it('is its fixed columns, each named minimum, the tick box, the menu and its side padding', () => {
    expect(tableMinWidth(withMin, { check: true, menu: true, compact: false })).toBe(150 + 140 + 86 + 30 + 30 + 24);
    expect(tableMinWidth(withMin, { check: false, menu: false, compact: true })).toBe(150 + 140 + 86 + 20);
  });

  it('is nothing when no column names a minimum', () => {
    expect(tableMinWidth(fixed, { check: true, menu: true, compact: false })).toBe(0);
  });
});

describe('a table in a narrow card', () => {
  it('keeps its columns and scrolls sideways when a column names a minimum', async () => {
    await render(<DataTable columns={withMin} rows={rows} rowKey={(r) => r.id} check menu />);
    const body = StyleSheet.flatten(screen.getByTestId('table-body').props.style as never) as { minWidth?: number };
    expect(body.minWidth).toBe(150 + 140 + 86 + 30 + 30 + 24);
    expect(screen.getAllByText('Amina Kato').length).toBe(3);
  });

  it('draws the sharing column at its minimum and lets it grow, so a long name cannot widen the table past its card', async () => {
    await render(<DataTable columns={withMin} rows={rows} rowKey={(r) => r.id} check menu />);
    const cell = StyleSheet.flatten(screen.getByText('Name').parent?.props.style as never) as { width?: number; flexGrow?: number; flexShrink?: number; flex?: number };
    expect(cell.width).toBe(150);
    expect(cell.flexGrow).toBe(1);
    expect(cell.flexShrink).toBe(0);
    expect(cell.flex).toBeUndefined();
  });

  it('leaves a sharing column to its share of the card when the table does not scroll', async () => {
    await render(<DataTable columns={fixed} rows={rows} rowKey={(r) => r.id} />);
    const cell = StyleSheet.flatten(screen.getByText('Name').parent?.props.style as never) as { width?: number; flex?: number };
    expect(cell.flex).toBe(1);
    expect(cell.width).toBeUndefined();
  });

  it('is drawn as before when no column names one', async () => {
    await render(<DataTable columns={fixed} rows={rows} rowKey={(r) => r.id} />);
    expect(screen.queryByTestId('table-body')).toBeNull();
    expect(screen.getAllByText('Amina Kato').length).toBe(3);
  });
});
