import { prospectusEditor as sample } from '@/mock/prospectus-editor';

import { activityIcon, adaptProspectus, type Content, examsOffered, fileRefusal, putAt, removeAt, resultToSend, type ResultForm, toSend } from './prospectusEditor';

const withContent = (change: Partial<Content>) => ({ ...sample, content: { ...sample.content, ...change } });

describe('Edit School Prospectus (mockup 18)', () => {
  it('shows the school’s people, levels and year, and says when one is missing', () => {
    const page = adaptProspectus(sample);
    expect(page.stats.map((x) => [x.value, x.label])).toEqual([
      ['1,240', 'Total Students'],
      ['87', 'Teaching Staff'],
      ['Senior 1 – 6', 'Levels Offered'],
      ['2008', 'Year Established'],
    ]);
    expect(page.ready).toEqual({ good: true, label: 'Good to go' });
    const bare = adaptProspectus({ ...withContent({ staff: 0 }), established: null });
    expect(bare.ready).toEqual({ good: false, label: '2 to add' });
    expect(bare.stats[1].value).toBe('Not recorded');
  });

  it('names levels by the classes Uganda knows them by, and others by their own name', () => {
    const levels = (list: string[], exams = sample.exams) => adaptProspectus({ ...sample, levels: list, exams }).stats[2].value;
    expect(levels(['O-Level'])).toBe('Senior 1 – 4');
    expect(levels(['A-Level'])).toBe('Senior 5 – 6');
    expect(levels(['Primary', 'O-Level'])).toBe('Primary 1 – 7, Senior 1 – 4');
    expect(levels(['Secondary'], [])).toBe('Secondary');
  });

  it('lists each cohort with its evidence, newest first', () => {
    const { results } = adaptProspectus(sample);
    expect(results.line).toBe('UCE Results • Upload certificates and verification evidence per cohort.');
    expect(results.transition).toBe('A-Level Transition');
    expect(results.rows[0]).toMatchObject({ year: '2025', cohort: 'Senior 4', candidates: '476', mean: 'C4 (3.7)', transition: '94.5%', status: { label: 'Verified', tone: 'green' }, evidence: { name: 'UCE_2025.pdf' } });
    expect(results.rows).toHaveLength(5);
  });

  it('says what is unknown, waiting or returned in a year’s results', () => {
    const [year] = sample.results;
    const rows = adaptProspectus({
      ...sample,
      results: [
        { ...year, exam: 'UACE', level: 'A-Level', status: 'waiting', candidates: null, mean_grade: '', transition_pct: null },
        { ...year, status: 'returned', note: 'The scan is cut off.' },
      ],
    }).results;
    expect(rows.transition).toBe('Went On');
    expect(rows.rows[0]).toMatchObject({ cohort: 'Senior 6 (UACE)', candidates: '–', mean: '–', transition: '–', status: { label: 'Waiting' } });
    expect(rows.rows[1]).toMatchObject({ status: { label: 'Sent back', tone: 'red' }, note: 'The scan is cut off.' });
  });

  it('shows projects, files, facilities and activities as the public profile will', () => {
    const page = adaptProspectus(withContent({ projects: sample.content.projects.map((p, i) => ({ ...p, published: i > 0 })) }));
    expect(page.projects[0]).toMatchObject({ title: 'Smart Irrigation for School Gardens', meta: 'Agriculture • Senior 3', status: { label: 'Hidden' } });
    expect(page.projects[1].status.label).toBe('Published');
    expect(page.resources[0].title).toBe('School Prospectus (PDF)');
    expect(page.resources[0].meta).toMatch(/KB • Updated 10 Dec 2026$/);
    expect(page.resources[2].title).toBe('Subject Course Guides (ZIP)');
    expect(page.facilities).toHaveLength(6);
    expect(page.sports[0]).toEqual({ label: 'Football', icon: 'ball' });
    expect(activityIcon('Quilting')).toBe('star');
  });

  it('says where the prospectus is with Maple', () => {
    expect(adaptProspectus(sample).notice).toBeUndefined();
    const sent = { status: 'submitted' as const, note: '', submitted_at: '2026-12-21T06:00:00Z', decided_at: null };
    expect(adaptProspectus({ ...sample, submission: sent }).notice).toMatchObject({ title: 'Maple is reviewing your prospectus', line: 'Sent 21 Dec 2026. Learners see it once Maple has approved it.' });
    expect(adaptProspectus({ ...sample, submission: sent, changed: true }).notice?.line).toContain('submit it again');
    const back = { ...sent, status: 'returned' as const, note: 'Say what you can show.', decided_at: '2026-12-21T09:00:00Z' };
    expect(adaptProspectus({ ...sample, submission: back }).notice).toMatchObject({ tone: 'bad', line: 'Say what you can show.' });
  });

  it('says which version is on the page', () => {
    const sent = { status: 'submitted' as const, note: '', submitted_at: '2026-12-21T06:00:00Z', decided_at: null };
    expect(adaptProspectus(sample).version).toBe('This is what your public profile shows.');
    expect(adaptProspectus({ ...sample, changed: true }).version).toBe('Draft saved. Learners see it once Maple has approved it.');
    expect(adaptProspectus({ ...sample, submission: sent }).version).toBe('This is the version Maple is reviewing.');
    expect(adaptProspectus({ ...sample, submission: { ...sent, status: 'returned' } }).version).toBe('This is the version Maple sent back.');
  });

  it('asks only for the examinations its levels sit', () => {
    expect(examsOffered(sample).map((e) => e.code)).toEqual(['UCE', 'UACE']);
    expect(examsOffered({ ...sample, levels: [] })).toHaveLength(3);
  });

  it('changes one item of a list and leaves the rest', () => {
    expect(putAt(['a', 'b'], 1, 'c')).toEqual(['a', 'c']);
    expect(putAt(['a'], null, 'b')).toEqual(['a', 'b']);
    expect(removeAt(['a', 'b'], 0)).toEqual(['b']);
  });

  it('sends only what the school decides, never the links it was shown', () => {
    const sent = toSend(sample.content);
    expect(Object.keys(sent)).not.toContain('cover_url');
    expect(sent.projects[0]).toEqual({ title: 'Smart Irrigation for School Gardens', area: 'Agriculture', class_label: 'Senior 3', photo: expect.any(String), published: true });
    expect(Object.keys(sent.resources[0])).toEqual(['title', 'media', 'file_name']);
  });

  it('works a year’s pass rate out from its grades, and asks for what is missing', () => {
    const form: ResultForm = { exam: 'UCE', year: '2025', candidates: '476', distinctions: '171', credits: '243', passes: '52', passRate: '', mean: 'C4 (3.7)', transition: '94.5', source: 'UNEB UCE 2025', fileName: 'UCE_2025.pdf' };
    expect(resultToSend(form, 2026)).toEqual({ exam: 'UCE', year: 2025, candidates: 476, distinctions: 171, credits: 243, passes: 52, mean_grade: 'C4 (3.7)', transition_pct: 94.5, source: 'UNEB UCE 2025', evidence_name: 'UCE_2025.pdf' });
    expect(resultToSend({ ...form, exam: 'UACE', passRate: '96' }, 2026)).toEqual({ exam: 'UACE', year: 2025, candidates: 476, pass_rate: 96, mean_grade: 'C4 (3.7)', transition_pct: 94.5, source: 'UNEB UCE 2025', evidence_name: 'UCE_2025.pdf' });
    expect(resultToSend({ ...form, passes: '200' }, 2026)).toMatch(/more than the candidates/);
    expect(resultToSend({ ...form, year: '2030' }, 2026)).toMatch(/year/);
    expect(resultToSend({ ...form, transition: '140' }, 2026)).toMatch(/0 to 100/);
    expect(resultToSend({ ...form, fileName: '' }, 2026)).toMatch(/certificate/);
    expect(resultToSend({ ...form, exam: 'UACE' }, 2026)).toMatch(/pass rate/);
  });

  it('refuses a file Maple would not keep before sending it', () => {
    const MB = 1024 * 1024;
    expect(fileRefusal('resource', { name: 'a.zip', type: 'application/zip', size: 20 * MB })).toBe('');
    expect(fileRefusal('resource', { name: 'a.zip', type: 'application/x-zip-compressed', size: 1 })).toBe('');
    expect(fileRefusal('resource', { name: 'a.pdf', type: 'application/pdf', size: 26 * MB })).toMatch(/25 MB/);
    expect(fileRefusal('photo', { name: 'a.pdf', type: 'application/pdf', size: 1 })).toMatch(/JPG/);
    expect(fileRefusal('evidence', { name: 'a.pdf', type: 'application/pdf', size: 6 * MB })).toMatch(/5 MB/);
  });
});
