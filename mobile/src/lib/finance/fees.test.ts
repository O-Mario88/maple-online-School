import { financeSchools, formatMoney, formatMoneyCompact, invoiceStatusLabel, parseAmount } from './fees';

describe('formatMoney', () => {
  it('shows whole shillings with separators', () => {
    expect(formatMoney(650000, 'UGX')).toBe('UGX 650,000');
    expect(formatMoney(0, 'UGX')).toBe('UGX 0');
  });
});

describe('financeSchools', () => {
  it('lists schools whose finances the API lets the person read', () => {
    const memberships = [
      { institution_id: 1, institution_name: 'Hill School', role: 'headteacher', status: 'active', sees_finances: true },
      { institution_id: 2, institution_name: 'Lake School', role: 'registrar', status: 'active', sees_finances: true },
      { institution_id: 3, institution_name: 'Old School', role: 'headteacher', status: 'suspended', sees_finances: true },
      { institution_id: 4, institution_name: 'Valley School', role: 'registrar', status: 'active', sees_finances: false },
    ];
    expect(financeSchools(memberships)).toEqual([
      { id: 1, name: 'Hill School' },
      { id: 2, name: 'Lake School' },
    ]);
  });
});

describe('invoiceStatusLabel', () => {
  it('reads plainly', () => {
    expect(invoiceStatusLabel('partially_paid')).toBe('Part paid');
    expect(invoiceStatusLabel('void')).toBe('Cancelled');
  });
});

describe('formatMoneyCompact', () => {
  test('shortens billions, millions and thousands', () => {
    expect(formatMoneyCompact(7_100_000_000, 'UGX')).toBe('UGX 7.1B');
    expect(formatMoneyCompact(2_900_000_000, 'UGX')).toBe('UGX 2.9B');
    expect(formatMoneyCompact(4_830_000, 'UGX')).toBe('UGX 4.83M');
    expect(formatMoneyCompact(420_000, 'UGX')).toBe('UGX 420K');
  });
  test('keeps small amounts exact', () => {
    expect(formatMoneyCompact(9_500, 'UGX')).toBe('UGX 9,500');
  });
  test('can keep a fixed number of decimal places, as the fees board writes its totals', () => {
    expect(formatMoneyCompact(185_600_000, 'UGX', 1)).toBe('UGX 185.6M');
    expect(formatMoneyCompact(41_250_000, 'UGX', 1)).toBe('UGX 41.3M');
    expect(formatMoneyCompact(3_000_000, 'UGX', 1)).toBe('UGX 3M');
  });
});

describe('parseAmount', () => {
  it('reads whole shillings, with or without commas and spaces', () => {
    expect(parseAmount('450000')).toBe(450000);
    expect(parseAmount('1,200,000')).toBe(1200000);
    expect(parseAmount(' 50 000 ')).toBe(50000);
  });

  it('refuses nothing, zero, negatives, decimals and words', () => {
    for (const text of ['', '0', '-5000', '1500.50', 'fifty']) expect(parseAmount(text)).toBeNull();
  });
});
