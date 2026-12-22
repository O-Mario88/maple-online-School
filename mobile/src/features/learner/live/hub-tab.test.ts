import { hubTabFrom } from './useLiveHub';

// Audit D-08: the parent home's Live Classes and Live Tutoring open the hub on their own tabs.
describe('the live hub tab an address opens', () => {
  it('reads a tab the hub has', () => {
    expect(hubTabFrom('bootcamp')).toBe('bootcamp');
    expect(hubTabFrom('tutor')).toBe('tutor');
  });

  it('opens on My Schedule without a tab, or with one it does not have', () => {
    expect(hubTabFrom(undefined)).toBe('all');
    expect(hubTabFrom('home')).toBe('all');
  });
});
