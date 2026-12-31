import { forgetAfterSignIn, linkOpened, namePage, openAfterSignIn, pageOnScreen, signInRanOut, takeAfterSignIn, whoRanOut } from './after-sign-in';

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

// Acceptance audit A20: signing in again opened Home, whatever page the person was on.
describe('a sign-in that ran out', () => {
  beforeEach(() => forgetAfterSignIn());

  it('goes back to the page it ran out on, with its query', () => {
    pageOnScreen('/learn/subjects/subject-2?tab=exercises&exercise=2');
    signInRanOut({ kept: false, person: 7 });
    expect(whoRanOut()).toBe(7);
    // A link the router moved them off is the same page: the reason stays.
    linkOpened('/learn/progress');
    expect(takeAfterSignIn()).toBe('/learn/subjects/subject-2?tab=exercises&exercise=2');
    expect(whoRanOut()).toBeUndefined();
  });

  it('is forgotten once they sign out themselves', () => {
    pageOnScreen('/learn/assignments/201');
    namePage('/learn/assignments/201', 'Percentages from the worksheet');
    signInRanOut({ kept: true });
    forgetAfterSignIn();
    expect(takeAfterSignIn()).toBeNull();
  });

  it('opens a link a signed-out visitor asked for', () => {
    linkOpened('/learn/progress?term=2');
    expect(takeAfterSignIn()).toBe('/learn/progress?term=2');
  });
});
