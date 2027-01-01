import { hubTabFrom, hubTabsFor } from './useLiveHub';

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

// Edwin, 1 Jan 2027: a learner's recordings are a tab of Video Lessons. Nothing changes for a parent.
describe('the live hub’s tabs', () => {
  it('leaves Recordings out for a learner and keeps it for a parent', () => {
    expect(hubTabsFor('learner').map((t) => t.key)).toEqual(['all', 'school', 'bootcamp', 'tutor']);
    expect(hubTabsFor('parent').map((t) => t.key)).toContain('recordings');
  });
});
