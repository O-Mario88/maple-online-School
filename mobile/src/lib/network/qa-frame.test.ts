import type { NavSection } from './feed';
import { qaNav, qaTabs } from './qa-frame';

const viewer: NavSection[] = [
  {
    items: [
      { key: 'home', label: 'Home', icon: 'home', href: '/network/teaching' },
      { key: 'classes', label: 'My Classes', icon: 'people', href: '/teach/learners' },
      { key: 'qa', label: 'Q&A with Learners', icon: 'help', href: '/network/teaching', count: 4 },
      { key: 'resources', label: 'Resources Library', icon: 'book', href: '/teach/library' },
      { key: 'messages', label: 'Messages', icon: 'chat', href: '/messages', count: 3 },
    ],
  },
];

describe("Q&A with Learners' own menu", () => {
  it("groups the teacher's menu under the design's headings, keeping their links and counts", () => {
    const nav = qaNav(viewer);
    expect(nav.map((s) => s.title)).toEqual(['Teaching', 'Resources', 'Professional Growth', 'Communication']);
    expect(nav[0].items.map((i) => [i.label, i.href, i.count])).toEqual([
      ['Home', '/network/teaching', undefined],
      ['My Classes', '/teach/learners', undefined],
      ['Q&A with Learners', '/network/teaching', 4],
    ]);
    expect(nav[1].items).toEqual([{ key: 'resources', label: 'Resource Library', icon: 'book', href: '/teach/library' }]);
    expect(nav[2].items).toEqual([]);
    expect(nav[3].items.map((i) => i.count)).toEqual([3]);
  });

  it("gives the phone's bar Home, Classes, Q&A and Messages from the same menu, then More", () => {
    expect(qaTabs(viewer).map((t) => [t.key, t.label, t.count])).toEqual([
      ['home', 'Home', undefined],
      ['classes', 'Classes', undefined],
      ['qa', 'Q&A', 4],
      ['messages', 'Messages', 3],
    ]);
  });
});
