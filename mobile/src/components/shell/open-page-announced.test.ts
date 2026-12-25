/**
 * Audit finding F-006: a menu highlights the page that is open, so it must say so to a screen reader too
 * (`aria-current="page"`, WCAG 2.2 4.1.2). `aria-selected` means nothing on a link or a menu item.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(__dirname, '../..');
const MENU_FILES = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => /(Sidebar|Frame|Chrome|ParentHomeViews)\.tsx$/.test(f));
/** An opening tag that is a link or a menu item and knows whether its page is the open one. */
const ITEM = /accessibilityRole="(?:menuitem|link)"\s+accessibilityState=\{\{[^}]*\bselected\b[^}]*\}\}\s*(\S+)/g;

describe('menus', () => {
  it('finds the portals’ menus', () => {
    const found = MENU_FILES.filter((f) => new RegExp(ITEM.source).test(readFileSync(join(SRC, f), 'utf8')));
    expect(found.length).toBeGreaterThanOrEqual(6);
  });

  it.each(MENU_FILES)('%s says which page is open', (file) => {
    const next = [...readFileSync(join(SRC, file), 'utf8').matchAll(ITEM)].map((m) => m[1]);
    expect(next.filter((attr) => !attr.startsWith('aria-current='))).toEqual([]);
  });
});
