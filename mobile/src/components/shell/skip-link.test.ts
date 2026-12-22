import { MAIN_ID, skipTarget } from './skip-target';

// Audit D-41 (WCAG 2.4.1 Bypass blocks): no page had a skip link, so a keyboard user tabbed through the whole menu on
// every page. The skip link moves focus to the page's main region, or failing that to its heading.
describe('where the skip link moves focus', () => {
  const finder = (found: Record<string, string>) => (selector: string) => found[selector] ?? null;

  it("goes to the page's main region by its id first", () => {
    expect(skipTarget(finder({ [`#${MAIN_ID}`]: 'scroll', '[role="main"]': 'other', h1: 'title' }))).toBe('scroll');
  });

  it('goes to any main landmark when the page draws its own', () => {
    expect(skipTarget(finder({ '[role="main"]': 'main', h1: 'title' }))).toBe('main');
  });

  it("goes to the page's heading when it has no main region", () => {
    expect(skipTarget(finder({ h1: 'title' }))).toBe('title');
    expect(skipTarget(finder({ '[role="heading"][aria-level="1"]': 'heading' }))).toBe('heading');
  });

  it('goes nowhere on a page with neither', () => {
    expect(skipTarget(finder({}))).toBeNull();
  });
});
