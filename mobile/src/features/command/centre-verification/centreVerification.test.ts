import { centreVerification } from '@/mock/command-center/centre-verification';

import { adaptVerification, type CentreInput, checkCertificate, type ProfileInput, pickAt, type VerificationInput } from './centreVerification';

const sample = centreVerification;
const page = (over: Partial<VerificationInput> = {}) => adaptVerification({ ...sample, ...over });
const centre = (over: Partial<CentreInput>) => page({ centres: [{ ...sample.centres[0], ...over }] }).lists.centres[0];
const profile = (over: Partial<ProfileInput['content']>) => page({ profiles: [{ ...sample.profiles[0], content: { ...sample.profiles[0].shown, ...over } }] }).lists.profiles[0];

describe('Centre verification (mockup 19)', () => {
  it('counts what waits in each tab', () => {
    expect(page().tabs.map((t) => t.label)).toEqual(['Centres (12)', 'Results (8)', 'School profiles (5)']);
  });

  it('draws a centre as the school sent it, beside what the certificate says', () => {
    const c = page().lists.centres[0];
    expect([c.title, c.subtitle, c.school, c.chip, c.status.label]).toEqual(['Uganda UNEB application', 'Centre verification · New submission', 'Riverside High School', 'U0418', 'In review']);
    expect(c.facts.map((f) => f.text)).toEqual(['Secondary school', 'Entebbe, Wakiso, Uganda', 'Private']);
    expect(c.boxes).toEqual([{ icon: 'school', label: 'Sitting centre', value: 'U0419 · Riverside High School Annex', pill: { label: 'Valid', tone: 'green', icon: 'tick' } }]);
    expect(c.columns.flat().map((r) => [r.label, r.lines.map((l) => l.text).join(' | ')])).toEqual([
      ['UNEB application No.', 'UNEB-2026-01487'],
      ['Centre code (applicant)', 'U0418'],
      ['Sitting centre code', 'U0419'],
      ['Exam sessions', 'UCE May 2027'],
      ['Application date', '7 Dec 2026'],
      ['Validity period', '1 Feb 2026 – 31 Jan 2028'],
      ['Submitted by', 'Peter Agaba (Registrar)'],
      ['Contact', '+256 772 419 663 | exams@riverside.example'],
    ]);
    expect(c.steps.map((x) => [x.title, x.state])).toEqual([
      ['Application submitted', 'done'],
      ['Initial check completed', 'done'],
      ['Awaiting final decision', 'now'],
    ]);
    expect(c.primary).toEqual({ act: 'approve', label: 'Approve' });
  });

  it('asks for the initial check before a centre can be approved, and calls nothing valid until then', () => {
    const c = centre({ checked: null, certificate: null, documents: sample.centres[0].documents.map((d) => ({ ...d, status: 'pending' as const })) });
    expect(c.primary).toEqual({ act: 'check', label: 'Complete initial check' });
    expect(c.boxes[0].pill).toMatchObject({ label: 'To check' });
    expect(c.evidence.every((e) => e.pill?.label === 'To check')).toBe(true);
    expect(c.columns.flat().find((r) => r.label === 'Validity period')?.lines[0].text).toBe('Read from the certificate');
    expect(c.steps.map((x) => x.title)).toEqual(['Application submitted', 'Awaiting initial check']);
  });

  it('does not call an old certificate valid when it ends before the papers', () => {
    const c = centre({ checked: null, certificate: { ref: 'UNEB-1', valid_from: '2025-02-01', valid_until: '2027-05-09' } });
    expect(c.boxes[0].pill).toMatchObject({ label: 'To check' });
  });

  it('tells what was asked for the last time', () => {
    const c = centre({ rounds: [{ status: 'returned', note: 'The stamp can’t be read.', submitted_at: '2026-12-01T06:00:00Z', decided_at: '2026-12-02T06:00:00Z', decided_by: 'Edwin' }] });
    expect(c.subtitle).toBe('Centre verification · Sent again');
    expect(c.steps[0]).toMatchObject({ title: 'Correction requested', line: '2 Dec 2026, 09:00 · The stamp can’t be read.', state: 'back' });
  });

  it('draws a year’s results with their change on the year before', () => {
    const r = page({ results: [{ ...sample.results[0], pass_rate_before: 91 }] }).lists.results[0];
    expect([r.title, r.boxes[0].value, r.boxes[0].pill?.label, r.primary.label]).toEqual(['UACE 2025 results', '94% of 156 candidates', '+3 points on 2024', 'Approve']);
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

  it('needs the reference and both days of a certificate', () => {
    expect(checkCertificate({ board_ref: ' ', valid_from: '2026-02-01', valid_until: '2028-01-31' })).toMatch(/number/);
    expect(checkCertificate({ board_ref: 'UNEB-1', valid_from: '2026-02-01', valid_until: '2026-02-01' })).toMatch(/last day/);
    expect(checkCertificate({ board_ref: ' UNEB-1 ', valid_from: '2026-02-01', valid_until: '2028-01-31' })).toEqual({ board_ref: 'UNEB-1', valid_from: '2026-02-01', valid_until: '2028-01-31' });
  });
});
