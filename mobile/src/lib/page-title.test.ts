import { navFor } from '@/lib/navigation';

import { pageTitle } from './page-title';

// Audit D-40 (WCAG 2.4.2 Page Titled): every page used to share the title "Maple Online School", so a screen reader
// user couldn't tell pages or browser tabs apart. Each page's title now names it, then Maple.
describe('the page title', () => {
  it("names a menu page by its menu label in the person's portal", () => {
    expect(pageTitle('/learn/assignments', navFor('learner'))).toBe('Assignments · Maple');
    expect(pageTitle('/admin/finance/fees', navFor('school'))).toMatch(/^Fee.* · Maple$/);
    // The pages inside My Plan keep their own names.
    expect(['/learn/plan', '/learn/progress', '/learn/careers'].map((p) => pageTitle(p, navFor('learner')))).toEqual(['My Plan · Maple', 'Progress · Maple', 'Career Compass · Maple']);
  });

  it("names each portal's home by its menu label", () => {
    expect(pageTitle('/', navFor('learner'))).toBe(`${navFor('learner').find((i) => i.href === '/')?.label} · Maple`);
  });

  it('names a page opened from a list by what it is, not by its number', () => {
    expect(pageTitle('/learn/assignments/2', navFor('learner'))).toBe('Assignment · Maple');
    expect(pageTitle('/learn/assignments/1/feedback', navFor('learner'))).toBe('Assignment feedback · Maple');
    expect(pageTitle('/messages/new', navFor('parent'))).toBe('New message · Maple');
    expect(pageTitle('/messages/3', navFor('parent'))).toBe('Conversation · Maple');
    expect(pageTitle('/report/1', navFor('parent'))).toBe('Report card · Maple');
  });

  it('names a public page without a menu', () => {
    expect(pageTitle('/sign-in', null)).toBe('Sign in · Maple');
    expect(pageTitle('/forgot-password', null)).toBe('Forgot password · Maple');
    expect(pageTitle('/', null)).toBe('Maple Online School');
  });

  it('falls back to the last named part of an address it does not know', () => {
    expect(pageTitle('/admin/finance/chart-of-accounts', null)).toBe('Chart of accounts · Maple');
    expect(pageTitle('/network/schools/greenhill', null)).toBe('School · Maple');
  });

  it('gives the served pages distinct titles, apart from one template opened for different records', () => {
    const pages = ['/curriculum', '/fees', '/inbox', '/learn/library', '/learn/live', '/learn/schools', '/more', '/network', '/plans', '/messages'];
    const titles = pages.map((p) => pageTitle(p, navFor('learner')));
    expect(new Set(titles).size).toBe(pages.length);
  });
});
