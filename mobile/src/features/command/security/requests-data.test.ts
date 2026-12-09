import { requestsCsv, requestsDesign } from './requests-data';
import { REQUESTS_API } from './requests-sample';

const BASE = 'http://localhost:8080';

describe('the Data Requests register from the API', () => {
  const { security: s, ranges } = requestsDesign(REQUESTS_API, BASE);

  it('draws the five tiles with their changes, a fall in rejections as good news', () => {
    expect(s.requestStats.map((k) => [k.label, k.value, k.delta])).toEqual([
      ['Total Requests', '128', '32%'],
      ['Pending', '28', '12%'],
      ['Processing', '46', '21%'],
      ['Completed', '48', '60%'],
      ['Rejected', '6', '50%'],
    ]);
    expect(s.requestStats[4]).toMatchObject({ down: true, good: true, caption: 'policy / invalid' });
  });

  it('counts the tabs as the design names them', () => {
    expect(s.requestTabs).toEqual([
      { label: 'All Requests', count: 128 },
      { label: 'Export Requests', count: 45, type: 'Export' },
      { label: 'Deletion Requests', count: 28, type: 'Deletion' },
      { label: 'Access Requests', count: 22, type: 'Access' },
      { label: 'Correction Requests', count: 18, type: 'Correction' },
      { label: 'Other', count: 15 },
    ]);
  });

  it('writes each request as the design does, in Kampala time, with its photo at the API', () => {
    const [first, deletion, rejected] = s.requests;
    expect(first).toMatchObject({ id: 'DRQ-20261026-001', submitted: 'Oct 26, 2026 14:32', type: 'Export', minor: true, avatar: `${BASE}/media/design/faces/sarah.png` });
    expect(first.note).toBeUndefined();
    expect(first.retained).toBeUndefined();
    expect(deletion.retained).toEqual(['Payment History']);
    expect(rejected).toMatchObject({ status: 'Rejected', note: 'Could not confirm the account holder.', avatar: undefined });
  });

  it('keeps the tenant filter, the scope descriptions, today and the month ranges', () => {
    expect(s.requestTenants).toEqual(['Green Valley Academy', 'Bright Future School', 'Maple Platform']);
    expect(s.scopeInfo).toEqual({ 'Personal Profile': 'Basic account information', 'Payment History': 'Invoices, receipts and refunds' });
    expect(s.TODAY).toBe('2026-10-26');
    expect(ranges[0]).toBe('Oct 1, 2026 – Oct 31, 2026');
  });

  it('saves the requests shown as CSV, one line each', () => {
    const csv = requestsCsv(s.requests).split('\n');
    expect(csv[0]).toBe('Request ID,Requester,Email,Type,Subject,Reason,Tenant / School,Submitted (UTC+3),Due,Status,Identity verified,Guardian verified,Kept by law,Link expires');
    expect(csv[2]).toContain('DRQ-20261026-002,Daniel Okello');
    expect(csv[2]).toContain(',Payment History,');
    expect(csv).toHaveLength(4);
  });
});
