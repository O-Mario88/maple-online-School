import { qrPath } from './qr';

describe('a QR code', () => {
  it('is one path of dark squares, a square to a unit, inside a four-square quiet zone', () => {
    const { size, d } = qrPath('ABCD-EFGH');
    // Version 1 is 21 squares a side.
    expect(size).toBe(29);
    // The top-left finder pattern starts with seven dark squares on its first row.
    expect(d.startsWith('M4 4h7')).toBe(true);
  });

  it('grows to hold longer text, such as a link', () => {
    const { size } = qrPath('https://maple.example/claim-child?code=ABCD-EFGH');
    expect(size).toBeGreaterThan(29);
    expect((size - 8 - 17) % 4).toBe(0);
  });
});
