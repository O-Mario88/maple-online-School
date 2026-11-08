import { designDataEnabled, designFromDatabase, mockEnabled } from './mock';

describe('mockEnabled', () => {
  it('is on only when the build sets EXPO_PUBLIC_MOCK_DATA to "true"', () => {
    expect(mockEnabled('true')).toBe(true);
    expect(mockEnabled(undefined)).toBe(false);
    expect(mockEnabled('')).toBe(false);
    expect(mockEnabled('false')).toBe(false);
    expect(mockEnabled('1')).toBe(false);
  });
});

describe('designDataEnabled', () => {
  it('gives the designed pages their sample data with either switch, so the real app can show the designs', () => {
    expect(designDataEnabled('true', undefined)).toBe(true);
    expect(designDataEnabled(undefined, 'true')).toBe(true);
    expect(designDataEnabled('true', 'true')).toBe(true);
  });

  it('is off in a deployment build, which sets neither', () => {
    expect(designDataEnabled(undefined, undefined)).toBe(false);
    expect(designDataEnabled('false', '1')).toBe(false);
  });
});

describe('demoPortalFromSearch', () => {
  // Imported lazily so the fixtures only load for this test.
  const { demoPortalFromSearch } = jest.requireActual<typeof import('@/mock/shared')>('@/mock/shared');

  it('reads the portal from ?as= in a design-build address', () => {
    expect(demoPortalFromSearch('?as=parent')).toBe('parent');
    expect(demoPortalFromSearch('?x=1&as=command')).toBe('command');
  });

  it('ignores a missing or unknown portal', () => {
    expect(demoPortalFromSearch('')).toBeNull();
    expect(demoPortalFromSearch('?as=hacker')).toBeNull();
  });
});

describe('signing in to a demo account by email', () => {
  const { demoAccounts, setActiveDemoByEmail } = jest.requireActual<typeof import('@/mock/shared')>('@/mock/shared');

  it('each demo address signs in to its own account, not the school one (they all end in @maple.school)', () => {
    for (const account of Object.values(demoAccounts)) expect(setActiveDemoByEmail(account.email).key).toBe(account.key);
  });

  it('other addresses are read by the name before the @', () => {
    expect(setActiveDemoByEmail('sarah.k@gmail.com').key).toBe('teacher');
    expect(setActiveDemoByEmail('head@kampala.school').key).toBe('student');
    expect(setActiveDemoByEmail('principal.james@x.org').key).toBe('institution');
    expect(setActiveDemoByEmail('amina@x.org').key).toBe('admin');
  });
});

describe('designFromDatabase', () => {
  it('draws the sample pages from the design database in the app built for it', () => {
    expect(designFromDatabase(undefined, 'true', 'database')).toBe(true);
  });

  it('keeps the bundled sample pages in the design build (faked API) and when no source is named', () => {
    expect(designFromDatabase('true', 'true', 'database')).toBe(false);
    expect(designFromDatabase(undefined, 'true', undefined)).toBe(false);
  });

  it('never applies to a deployment build', () => {
    expect(designFromDatabase(undefined, undefined, 'database')).toBe(false);
  });
});
