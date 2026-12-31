/**
 * The Study Squads page's rules (Edwin's specification of 24 Dec 2026): a chat opens only when everything he requires
 * is done, a case waits until it is decided, a learner's own part is counted apart from the squad's, and the exported
 * log names no learner.
 */
import { mock } from '@/mock';

import { sampleView } from './squads-sample';
import { byDay, contextOf, dayLabel, decisionLabel, eventWhen, findCases, findEvents, findSquads, findTasks, initialsOf, LOG_PAGE, logRows, pagerOf, readyToOpen, received, setupSteps, setupSummary, squadOf, tabOf, toSetUp, waiting } from './squads-page';

const view = sampleView(mock.teacher.studySquads);
const EVERY = { words: '', squad: 'all', group: 'all', span: '7', newestFirst: true } as const;

describe('a squad’s chat', () => {
  it('opens only when all that is required is done, and the opening is the last of the eight', () => {
    const geometry = squadOf(view.squads, 'geometry-circle')!;

    expect(setupSteps(geometry)).toHaveLength(8);
    expect(readyToOpen(geometry)).toBe(false);
    expect(readyToOpen({ ...geometry, setup: { ...geometry.setup, moderator: 'Mr Daniel Kato' } })).toBe(true);
    for (const key of ['classActive', 'learnersVerified', 'rulesSet', 'reporting', 'serverModeration', 'permissions'] as const) {
      expect(readyToOpen({ ...geometry, setup: { ...geometry.setup, moderator: 'Mr Daniel Kato', [key]: false } })).toBe(false);
    }
  });

  it('asks for the first closed squad to be set up, in the mockup’s three lines', () => {
    const squad = toSetUp(view.squads)!;

    expect(squad.name).toBe('Geometry Circle');
    expect(setupSummary(squad).map((s) => [s.label, s.done])).toEqual([
      ['5 learners verified', true],
      ['Class rules set', true],
      ['Assign a moderator', false],
    ]);
    expect(toSetUp(view.squads.filter((s) => s.chat !== 'closed'))).toBeNull();
  });
});

describe('finding', () => {
  it('finds squads by name, topic, member and the state of their chat', () => {
    expect(findSquads(view.squads, '', 'all').map((s) => s.members.length)).toEqual([5, 4, 5, 5, 4]);
    expect(findSquads(view.squads, 'fractions', 'all').map((s) => s.name)).toEqual(['Number Sense']);
    expect(findSquads(view.squads, '', 'paused').map((s) => s.name)).toEqual(['Algebra Lab']);
    expect(findSquads(view.squads, 'fractions', 'paused')).toEqual([]);
  });

  it('keeps a decided case out of what waits', () => {
    const cases = view.cases.map((c, i) => (i === 0 ? { ...c, decided: { decision: 'remove' as const, note: 'Unkind.', by: 'Mr Daniel Kato' } } : c));

    expect(waiting(view.cases)).toHaveLength(3);
    expect(findCases(cases, view.squads, 'waiting', 'all', '').map((c) => c.id)).toEqual(['case-2', 'case-3']);
    expect(findCases(cases, view.squads, 'resolved', 'all', '').map((c) => c.id)).toEqual(['case-1']);
    expect(findCases(cases, view.squads, 'waiting', 'link', '').map((c) => c.id)).toEqual(['case-2']);
    expect(findCases(cases, view.squads, 'waiting', 'all', 'data').map((c) => c.id)).toEqual(['case-3']);
  });

  it('finds group tasks by title, squad and standing', () => {
    expect(findTasks(view.tasks, view.squads, 'in_progress', '').map((t) => t.title)).toEqual(['Linear equations', 'School garden layout']);
    expect(findTasks(view.tasks, view.squads, 'all', 'explorers').map((t) => t.title)).toEqual(['Class survey']);
  });
});

describe('a moderation case', () => {
  it('shows the reported message with the one before and the one after', () => {
    expect(contextOf(view.cases[0]).map((m) => [m.by.name, m.time, m.reported])).toEqual([
      ['Grace N.', '3:10 PM', false],
      ['Joel K.', '3:11 PM', true],
      ['Amina N.', '3:12 PM', false],
    ]);
  });

  it('names its choices by what is decided', () => {
    expect([decisionLabel('keep', 'report'), decisionLabel('remove', 'report'), decisionLabel('escalate', 'report')]).toEqual(['Keep message', 'Remove message', 'Escalate']);
    expect(decisionLabel('remove', 'link')).toBe('Remove link');
  });
});

describe('group work', () => {
  it('counts each learner’s own part, not the squad’s file', () => {
    expect(received(view.tasks[0])).toEqual({ done: 4, of: 5, percent: 80 });
    expect(received(view.tasks[3])).toEqual({ done: 0, of: 0, percent: 0 });
  });
});

describe('the activity log', () => {
  it('lists the week’s 42 events newest first, seven to a page, under their days', () => {
    const found = findEvents(view.log, view.squads, EVERY, view.today);
    const days = byDay(found.slice(0, LOG_PAGE), view.today);

    expect(found).toHaveLength(42);
    expect(days.map((d) => [d.label, d.events.length])).toEqual([
      ['Today, 24 Dec', 5],
      ['Yesterday, 23 Dec', 2],
    ]);
    expect(eventWhen(days[0].events[2])).toBe('24 Dec 2026 · 10:18 AM EAT');
    expect(dayLabel('2026-12-22', view.today)).toBe('22 Dec');
  });

  it('narrows by squad, kind of event, day and words, and turns round', () => {
    expect(findEvents(view.log, view.squads, { ...EVERY, squad: 'algebra-lab' }, view.today)).toHaveLength(2);
    expect(findEvents(view.log, view.squads, { ...EVERY, group: 'moderation', squad: 'algebra-lab' }, view.today).map((e) => e.kind)).toEqual(['chat_paused']);
    expect(findEvents(view.log, view.squads, { ...EVERY, words: 'grace' }, view.today)).toHaveLength(1);
    expect(findEvents(view.log, view.squads, EVERY, '2026-12-30').every((e) => e.at >= '2026-12-24')).toBe(true);
    expect(findEvents(view.log, view.squads, { ...EVERY, newestFirst: false }, view.today)[0].at < '2026-12-19').toBe(true);
  });

  it('exports who did each thing, learners too, and no reason', () => {
    const rows = logRows(findEvents(view.log, view.squads, EVERY, view.today), view.squads);
    const words = JSON.stringify(rows);

    expect(rows[2]).toEqual(['24 Dec 2026 · 10:32 AM EAT', 'File shared', 'Business Arithmetic', view.log.find((e) => e.kind === 'file_shared')!.by.name]);
    expect(rows[2][3]).not.toBe('A learner');
    expect(rows[3][3]).toBe('Mr Daniel Kato');
    for (const why of view.log.map((e) => e.reason).filter(Boolean)) expect(words).not.toContain(why);
    expect(words).not.toContain('learner report');
  });

  it('shows three page numbers around the open one', () => {
    expect(pagerOf(1, 6)).toEqual([1, 2, 3]);
    expect(pagerOf(4, 6)).toEqual([3, 4, 5]);
    expect(pagerOf(6, 6)).toEqual([4, 5, 6]);
    expect(pagerOf(1, 2)).toEqual([1, 2]);
  });
});

it('reads the tab from the address and the letters for a camera that is off', () => {
  expect([tabOf('moderation'), tabOf('nothing'), tabOf(undefined)]).toEqual(['moderation', 'squads', 'squads']);
  expect([initialsOf('Samuel O.'), initialsOf('Mr Daniel Kato')]).toEqual(['SO', 'DK']);
});
