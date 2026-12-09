import { claimCardsHtml, claimLink, qrSvg } from './claim-cards';

const CARD = { n: 1, learner: 'Daniel <Okello>', class: 'P4A', phone: '+256 772 123 456', email: 'd@x.co', code: 'ABCD-EFGH', expires_at: '2027-01-08T00:00:00Z' };

describe('parent claim cards', () => {
  it('links a code to the claim page on the site, or is the bare code where there is no site', () => {
    expect(claimLink('ABCD-EFGH', 'https://maple.example')).toBe('https://maple.example/claim-child?code=ABCD-EFGH');
    expect(claimLink('ABCD-EFGH', 'https://maple.example/')).toBe('https://maple.example/claim-child?code=ABCD-EFGH');
    expect(claimLink('ABCD-EFGH', '')).toBe('ABCD-EFGH');
  });

  it('draws a QR code as an SVG of dark squares on a quiet zone', () => {
    const svg = qrSvg('ABCD-EFGH');
    // Version 1 is 21 modules a side, with a four-module quiet zone around it.
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 29 29"/);
    expect(svg).toContain('<path');
    // The top-left finder pattern starts with seven dark modules on its first row.
    expect(svg).toContain('M4 4h7');
  });

  it('prints one card per learner with its QR code, code and use-by date, escaping what the school typed', () => {
    const html = claimCardsHtml([CARD, { ...CARD, n: 2, code: 'JKLM-NPQR' }], { school: 'Kampala Hill School', origin: 'https://maple.example' });
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html.match(/class="card"/g)).toHaveLength(2);
    expect(html.match(/<svg /g)).toHaveLength(2);
    expect(html).toContain('Daniel &lt;Okello&gt;');
    expect(html).not.toContain('Daniel <Okello>');
    expect(html).toContain('ABCD-EFGH');
    expect(html).toContain('Use by Jan 8, 2027');
    expect(html).toContain('Kampala Hill School');
    expect(html).toContain('maple.example/claim-child');
  });
});
