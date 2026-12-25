import { schoolApprovals } from '@/mock/command-center/school-approvals';

import { adaptApprovals, type ApprovalsInput, checkCorrection, pickAt, type ProfileInput } from './schoolApprovals';

const sample = schoolApprovals;
const page = (over: Partial<ApprovalsInput> = {}) => adaptApprovals({ ...sample, ...over });
const profile = (over: Partial<ProfileInput['content']>) => page({ profiles: [{ ...sample.profiles[0], content: { ...sample.profiles[0].shown, ...over } }] }).lists.profiles[0];

describe('School approvals (mockup 19)', () => {
  it('counts what waits in each tab', () => {
    expect(page().tabs.map((t) => t.label)).toEqual(['Results (8)', 'School profiles (5)']);
  });

  it('tells what was asked for the last time', () => {
    const r = page({ results: [{ ...sample.results[0], rounds: [{ status: 'returned', note: 'The stamp can’t be read.', submitted_at: '2026-12-01T06:00:00Z', decided_at: '2026-12-02T06:00:00Z', decided_by: 'Edwin' }] }] }).lists.results[0];
    expect(r.subtitle).toBe('Results verification · Sent again');
    expect(r.steps.map((x) => [x.title, x.state])).toEqual([
      ['Correction requested', 'back'],
      ['Sent again', 'done'],
      ['Awaiting final decision', 'now'],
    ]);
    expect(r.steps[0].line).toBe('2 Dec 2026, 09:00 · The stamp can’t be read.');
  });

  it('draws a year’s results with their change on the year before', () => {
    const r = page({ results: [{ ...sample.results[0], pass_rate_before: 91 }] }).lists.results[0];
    expect([r.title, r.boxes[0].value, r.boxes[0].pill?.label]).toEqual(['UACE 2025 results', '94% of 156 candidates', '+3 points on 2024']);
    expect(r.evidence).toHaveLength(1);
    expect(page({ results: [{ ...sample.results[0], candidates: null, distinctions: null, credits: null, passes: null }] }).lists.results[0].boxes[0]).toMatchObject({ value: '94%', pill: undefined });
  });

  it('lists only what a school changed on its profile', () => {
    const p = profile({ tagline: 'Science by the lake', sports: ['Netball', 'Swimming'], students: sample.profiles[0].shown.students + 10 });
    expect(p.changes?.map((x) => x.label)).toEqual(['Tagline', 'Students', 'Sports']);
    expect(p.changes?.[0]).toMatchObject({ now: 'Science by the lake' });
    expect(p.boxes[0]).toMatchObject({ value: 'Tagline, Students, Sports', pill: { label: '3 changes' } });
    expect(p.evidence).toEqual([]);
  });

  it('says what was added to a list and what was taken off it, and gives new pictures and files as evidence', () => {
    const shown = { ...sample.profiles[0].shown, clubs: ['Debate', 'Chess'], projects: [] };
    const content = { ...shown, clubs: ['Chess', 'Coding'], projects: [{ title: 'School farm', area: 'Agriculture', class_label: 'Senior 2', photo: 'media:1', photo_url: '/f/1', published: true }] };
    const p = page({ profiles: [{ ...sample.profiles[0], shown, content }] }).lists.profiles[0];
    expect(p.changes).toEqual([
      { label: 'Projects', was: '', now: 'Added: School farm' },
      { label: 'Clubs', was: '', now: 'Added: Coding. Removed: Debate' },
    ]);
    expect(p.evidence.map((e) => [e.name, e.kind, e.url])).toEqual([['School farm', 'picture', '/f/1']]);
  });

  it('stays on the item being read, and moves to the next once it is decided', () => {
    const list = [{ id: 4 }, { id: 9 }, { id: 2 }];
    expect(pickAt(list, { id: 9, at: 0 })).toBe(1);
    expect(pickAt(list, { id: 7, at: 1 })).toBe(1);
    expect(pickAt(list, { id: 7, at: 3 })).toBe(2);
    expect(pickAt([], { id: 7, at: 3 })).toBe(-1);
  });

  it('needs a correction to say what to put right', () => {
    expect(checkCorrection({ note: '  ' })).toMatch(/put right/);
    expect(checkCorrection({ note: ' Send the certificate again. ' })).toEqual({ note: 'Send the certificate again.' });
  });
});
