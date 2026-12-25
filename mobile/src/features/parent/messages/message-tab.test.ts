import { messageTabFrom } from './MessagesParts';

// Audit D-08: "My Teachers" opens Messages on its Teachers tab (/messages?tab=teachers), apart from Messages itself.
describe('the messages tab an address opens', () => {
  it('reads the tab from the address, whatever its case', () => {
    expect(messageTabFrom('teachers')).toBe('Teachers');
    expect(messageTabFrom('Announcements')).toBe('Announcements');
  });

  it('opens on All without a tab, or with one it does not know', () => {
    expect(messageTabFrom(undefined)).toBe('All');
    expect(messageTabFrom('grades')).toBe('All');
    expect(messageTabFrom(['teachers', 'all'])).toBe('All');
  });
});
