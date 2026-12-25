import { openAfterSignIn, takeAfterSignIn } from './after-sign-in';

describe('the page opened after signing in', () => {
  it('is used once', () => {
    openAfterSignIn('/join/482915');
    expect(takeAfterSignIn()).toBe('/join/482915');
    expect(takeAfterSignIn()).toBeNull();
  });

  it('is only ever one of Maple’s own pages', () => {
    for (const path of ['https://example.com', '//example.com', '/\\example.com', 'join/1']) {
      openAfterSignIn(path);
      expect(takeAfterSignIn()).toBeNull();
    }
  });
});
