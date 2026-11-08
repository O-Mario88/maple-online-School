import { drawsWhileRestoring, goesHomeOnSignIn, signedOutLanding } from './landing';

describe('signedOutLanding', () => {
  it('sends signed-out web visitors at / to the public homepage when it has its content', () => {
    expect(signedOutLanding('web', true)).toBe('welcome');
  });

  it('keeps deployment web builds on sign-in while the homepage says "Coming soon"', () => {
    expect(signedOutLanding('web', false)).toBe('sign-in');
  });

  it('keeps the phone apps on sign-in', () => {
    expect(signedOutLanding('ios', true)).toBe('sign-in');
    expect(signedOutLanding('android', true)).toBe('sign-in');
  });
});

describe('goesHomeOnSignIn', () => {
  it('opens the dashboard right after someone signs in, not the page sign-in falls back to', () => {
    expect(goesHomeOnSignIn('signedOut', 'signedIn')).toBe(true);
  });

  it('leaves a restored session where its address points, and does nothing on sign-out', () => {
    expect(goesHomeOnSignIn('restoring', 'signedIn')).toBe(false);
    expect(goesHomeOnSignIn('signedIn', 'signedOut')).toBe(false);
    expect(goesHomeOnSignIn('signedIn', 'signedIn')).toBe(false);
    expect(goesHomeOnSignIn(undefined, 'signedIn')).toBe(false);
  });
});

describe('drawsWhileRestoring', () => {
  it('draws public pages and sign-in at once, so the server sends a page with content', () => {
    for (const path of ['/welcome', '/sign-in', '/sign-up', '/schools/pricing', '/courses/complete-mathematics-primary-7', '/@amina', '/pricing?plan=growth', '/live/p7-maths']) {
      expect([path, drawsWhileRestoring(path)]).toEqual([path, true]);
    }
  });

  it('keeps signed-in pages waiting for the saved session, so a returning user is never bounced to sign-in', () => {
    for (const path of ['/', '/learn/library', '/admin/finance/fees', '/teach/studio', '/command/overview', '/classroom/p7', '/counseling/abc', '/unknown-page']) {
      expect([path, drawsWhileRestoring(path)]).toEqual([path, false]);
    }
  });
});

describe('the pages that draw while the session loads match the root layout', () => {
  /// <reference types="node" />
  const fs = jest.requireActual<typeof import('fs')>('fs');
  const path = jest.requireActual<typeof import('path')>('path');
  const layout = fs.readFileSync(path.resolve(__dirname, '../app/_layout.tsx'), 'utf8');
  const screens = [...layout.matchAll(/<Stack\.Screen name="([^"]+)"/g)].map((m) => m[1]);
  const signedInOnly = new Set(['(app)', 'classroom/[slug]', 'counseling/[session]']);

  it('draws every screen the root layout opens to everyone or to signed-out visitors', () => {
    const open = screens.filter((s) => !signedInOnly.has(s));
    expect(open.length).toBeGreaterThan(20);
    const sample = (screen: string) => '/' + screen.replace('[handle]', '@someone').replace(/\[[^\]]+\]/g, 'x').replace(/\/index$/, '');
    expect(open.filter((s) => !drawsWhileRestoring(sample(s)))).toEqual([]);
  });

  it('keeps every signed-in-only screen waiting', () => {
    expect(['/', '/classroom/x', '/counseling/x'].filter(drawsWhileRestoring)).toEqual([]);
  });
});
