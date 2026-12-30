import { activeLabel, buildLayoutFrame, drawsPortalTabs, frameSideWidth, hidesAppBars, layoutFrame, ownFrame, refusedFrame, routePath } from './portal-frame';

describe('routePath', () => {
  it('turns a screen name into the path it serves', () => {
    expect(routePath('index')).toBe('/');
    expect(routePath('messages/index')).toBe('/messages');
    expect(routePath('family/attendance')).toBe('/family/attendance');
  });

  it('fills dynamic segments from the params, and keeps the segment when a param is missing', () => {
    expect(routePath('teach/live-host/[sessionId]', { sessionId: '42' })).toBe('/teach/live-host/42');
    expect(routePath('messages/[id]')).toBe('/messages/[id]');
  });
});

describe('ownFrame', () => {
  it('names the frame a designed page draws itself', () => {
    expect(ownFrame('school', '/')).toBe('school');
    expect(ownFrame('command', '/')).toBe('school');
    expect(ownFrame('learner', '/admin/rosters')).toBe('school');
    expect(ownFrame('school', '/command/overview')).toBe('school');
    expect(ownFrame('command', '/command/alignment')).toBe('school');
    expect(ownFrame('parent', '/family/academics')).toBe('parent');
    // Fees & learning progress draws the parent frame (Edwin, 18 Dec 2026); a learner's Fees keeps the layout's.
    expect(ownFrame('parent', '/fees')).toBe('parent');
    expect(ownFrame('learner', '/fees')).toBeNull();
    // The live host console is a room of its own; every other teacher page sits under the shell's one header.
    expect(ownFrame('teacher', '/teach/host')).toBe('teacher');
    expect(ownFrame('teacher', '/teach/live-host/42')).toBe('teacher');
    expect(ownFrame('learner', '/learn/library')).toBe('learner');
  });

  it('is null for a page that leaves the frame to the layout', () => {
    expect(ownFrame('school', '/messages')).toBeNull();
    expect(ownFrame('parent', '/family/attendance')).toBeNull();
    expect(ownFrame('teacher', '/')).toBeNull();
    // A teacher who counsels keeps their own menu around the school's Counselling page.
    expect(ownFrame('teacher', '/admin/counselling')).toBeNull();
    expect(ownFrame('school', '/admin/counselling')).toBe('school');
    expect(ownFrame('teacher', '/learn/live')).toBeNull();
    for (const page of ['/teach/studio', '/teach/course-editor', '/teach/attendance', '/teach/attendance/7', '/teach/verification', '/teach/library']) {
      expect(ownFrame('teacher', page)).toBeNull();
    }
    expect(ownFrame('parent', '/learn/library')).toBeNull();
  });
});

describe('layoutFrame', () => {
  it("keeps each portal's frame on its pages that don't draw it", () => {
    expect(layoutFrame('school', '/messages')).toBe('school');
    expect(layoutFrame('school', '/more')).toBe('school');
    expect(layoutFrame('parent', '/family/attendance')).toBe('parent');
    expect(layoutFrame('parent', '/learn/library')).toBe('parent');
  });

  it('draws nothing around a page that draws its own frame', () => {
    expect(layoutFrame('school', '/admin/finance/fees')).toBeNull();
    expect(layoutFrame('parent', '/messages')).toBeNull();
    expect(layoutFrame('teacher', '/teach/calendar')).toBeNull();
    expect(layoutFrame('teacher', '/messages')).toBeNull();
    expect(layoutFrame('teacher', '/messages/1')).toBeNull();
    expect(layoutFrame('teacher', '/teach/grading')).toBeNull();
    expect(layoutFrame('teacher', '/teach/class-spaces')).toBeNull();
    expect(layoutFrame('teacher', '/teach/assignments/new')).toBeNull();
    expect(layoutFrame('teacher', '/teach/storefront')).toBeNull();
    expect(layoutFrame('teacher', '/teach/earnings')).toBeNull();
    expect(layoutFrame('teacher', '/learn/library')).toBeNull();
  });

  it('leaves full-screen rooms and the reader alone', () => {
    expect(layoutFrame('teacher', '/teach/host')).toBeNull();
    expect(layoutFrame('teacher', '/teach/live-host/42')).toBeNull();
    expect(layoutFrame('parent', '/learn/live-room')).toBeNull();
    expect(layoutFrame('parent', '/learn/library/7')).toBeNull();
  });

  it("draws the Plans page inside the role's own frame, as any other page", () => {
    expect(layoutFrame('school', '/plans')).toBe('school');
    expect(layoutFrame('parent', '/plans')).toBe('parent');
  });

  it('draws nothing for the learner and the teacher, whose one header and menu come from the shell on every page', () => {
    expect(layoutFrame('learner', '/messages')).toBeNull();
    for (const page of ['/', '/more', '/learn/live', '/curriculum', '/report/2', '/teach/shorts', '/teach/studio', '/teach/attendance/7', '/teach/library']) {
      expect(layoutFrame('teacher', page)).toBeNull();
    }
  });
});

describe('buildLayoutFrame', () => {
  it('draws the school frame around school pages in a real build, as the designs do', () => {
    expect(buildLayoutFrame('school', '/messages', false)).toBe('school');
    expect(buildLayoutFrame('school', '/learn/live', false)).toBe('school');
  });

  it('leaves a teacher page to the shell in every build', () => {
    expect(buildLayoutFrame('teacher', '/learn/live', false)).toBeNull();
    expect(buildLayoutFrame('teacher', '/learn/live', true)).toBeNull();
    expect(buildLayoutFrame('teacher', '/learn/library', false)).toBeNull();
  });

  it('draws the parent frame around parent pages in a real build too, naming the signed-in parent and their children', () => {
    expect(buildLayoutFrame('parent', '/family/attendance', false)).toBe('parent');
    expect(buildLayoutFrame('parent', '/family/approvals', false)).toBe('parent');
    // Fees & learning progress draws the parent frame itself on real data (18 Dec 2026).
    expect(buildLayoutFrame('parent', '/fees', false)).toBeNull();
    expect(buildLayoutFrame('parent', '/family/attendance', true)).toBe('parent');
    expect(buildLayoutFrame('parent', '/messages', false)).toBeNull();
  });

  it('still draws nothing around a school page that draws its own frame', () => {
    expect(buildLayoutFrame('school', '/admin/finance/fees', false)).toBeNull();
  });
});

describe('activeLabel', () => {
  const nav = [
    { label: 'Dashboard', href: '/' },
    { label: 'Fees', href: '/admin/finance/fees' },
    { label: 'Communication', href: '/messages' },
  ];

  it('tints the menu item for this page or one of its sub-pages', () => {
    expect(activeLabel(nav, '/messages')).toBe('Communication');
    expect(activeLabel(nav, '/messages/12')).toBe('Communication');
  });

  it('never tints Home for a sub-page, and is empty off the menu', () => {
    expect(activeLabel(nav, '/more')).toBe('');
  });
});

describe('hidesAppBars', () => {
  const page = (path: string, more: Partial<Parameters<typeof hidesAppBars>[0]> = {}) => hidesAppBars({ path, design: false, locked: false, readerFocus: false, ...more });

  it('hides the bars while a library book holds the screen, in real builds too', () => {
    expect(page('/learn/library/b1', { readerFocus: true })).toBe(true);
    expect(page('/learn/library/b1')).toBe(false);
  });

  it('lets Q&A with Learners draw its own bars and trial card, in both builds', () => {
    expect(page('/network/questions/1')).toBe(true);
    expect(page('/network/questions/1', { design: true })).toBe(true);
    expect(page('/network/teaching')).toBe(false);
  });

  it('keeps the bars on other pages, and on a page the free month no longer covers', () => {
    expect(page('/learn/progress', { readerFocus: true })).toBe(false);
    expect(page('/learn/library/b1', { readerFocus: true, locked: true })).toBe(false);
  });

  it('keeps the live rooms full screen, in real builds too once their design runs on the API', () => {
    expect(page('/learn/live-room', { design: true })).toBe(true);
    expect(page('/teach/live-host/42', { design: true })).toBe(true);
    expect(page('/learn/live-room')).toBe(true);
    expect(page('/teach/live-host/42')).toBe(true);
  });
});

describe('drawsPortalTabs', () => {
  it("gives a page the school layout frames its portal's phone tab bar, in real builds too", () => {
    expect(drawsPortalTabs(false, 'school')).toBe(true);
  });

  it("gives a page the parent layout frames the parent's phone tab bar, as the parent designs draw it", () => {
    expect(drawsPortalTabs(false, 'parent')).toBe(true);
  });

  it('keeps the shared tab bar on a real page with no portal frame, and the portal bar on designed pages', () => {
    expect(drawsPortalTabs(false, null)).toBe(false);
    expect(drawsPortalTabs(true, null)).toBe(true);
  });
});

describe('refusedFrame', () => {
  it("keeps the account's own menu around a page its role can't open", () => {
    expect(refusedFrame('school')).toBe('school');
    expect(refusedFrame('parent')).toBe('parent');
    for (const drawnByShell of ['learner', 'teacher', 'command']) expect(refusedFrame(drawnByShell)).toBeNull();
  });
});

describe('frameSideWidth', () => {
  it("gives the school frame its sidebar's full 232, so the menu is not cut at the right", () => {
    expect(frameSideWidth('school')).toBe(232);
  });

  it('keeps the parent sidebar at 214 and gives a frame with no sidebar none', () => {
    expect(frameSideWidth('parent')).toBe(214);
    expect(frameSideWidth(null)).toBe(0);
  });
});
