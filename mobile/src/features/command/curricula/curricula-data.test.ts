import { curriculaDesign, frameworkJson, subjectTemplateCsv, templateFileName } from './curricula-data';
import { CURRICULA_API } from './curricula-sample';

describe('the curricula page as the design draws it', () => {
  const d = curriculaDesign(CURRICULA_API, 'http://localhost:8188');

  it('fills the tiles from the API’s figures', () => {
    const tile = (label: string) => d.stats.find((s) => s.label === label);
    expect(tile('Curriculum Frameworks')).toMatchObject({ value: '2', caption: 'UNEB, KCSE', icon: 'layers', tone: 'blue' });
    expect(tile('Subjects')).toMatchObject({ value: '142', caption: 'Across all frameworks' });
    expect(tile('Grade/Level Nodes')).toMatchObject({ value: '1,620', caption: 'With learning objectives' });
    expect(tile('Past Papers')).toMatchObject({ value: '18,242', caption: 'Digitized & tagged' });
    expect(tile('Schools Using Templates')).toMatchObject({ value: '12,480', delta: '28% from last term', tone: 'red' });
    expect(tile('Schools Using Templates')?.down).toBeFalsy();
  });

  it('shows a fall in schools using the templates as a fall', () => {
    const fell = curriculaDesign({ ...CURRICULA_API, changes: { schools_using: -4 } }, '');
    expect(fell.stats.at(-1)).toMatchObject({ delta: '4% from last term', down: true });
  });

  it('lists the frameworks with their crests from the API’s address, and the regions they are in', () => {
    expect(d.frameworks.map((f) => f.id)).toEqual(['uneb', 'kcse', 'cbc']);
    expect(d.frameworks[0]).toMatchObject({ short: 'UNEB', crest: 'http://localhost:8188/api/v1/site/assets/curricula/crest-uneb.jpg', gradeRange: 'P1 – S6', paperYears: '1990 – 2024', clones: 12480, active: true });
    expect(d.frameworks[1].crest).toBeNull();
    expect(d.frameworks[2].active).toBe(false);
    expect(d.regions).toEqual(['All Regions', 'East Africa', 'International']);
    expect(d.statuses).toEqual(['Status', 'Active', 'Draft']);
    expect(d.tabs[0]).toBe('Subjects');
  });

  it('gives each framework its own subjects, what the preview knows and its versions', () => {
    const uneb = d.byFramework?.uneb;
    expect(uneb?.subjects.map((s) => [s.id, s.name])).toEqual([
      [11, 'Mathematics'],
      [12, 'Physics'],
      [13, 'Kiswahili'],
    ]);
    expect(uneb?.preview.Mathematics).toEqual({ about: 'Develops logical thinking and problem solving.', topics: ['Trigonometry', 'Vectors and Matrices'], schools: 12480, teachers: 18560 });
    expect(uneb?.preview.Physics).toBeUndefined();
    expect(uneb?.versions[0]).toEqual({ v: 'v3', date: 'Feb 2, 2026', by: 'Curriculum Team', note: 'Lower-secondary competency update' });
    expect(d.byFramework?.kcse.subjects).toEqual([]);
  });

  it('exports a framework as JSON and a subject’s template as CSV', () => {
    const f = d.frameworks[0];
    const subjects = d.byFramework?.uneb.subjects ?? [];
    const json = JSON.parse(frameworkJson(f, subjects, d.byFramework?.uneb.versions ?? []));
    expect(json).toMatchObject({ framework: 'UNEB – Uganda', board: 'Uganda National Examinations Board', version: 3, subjects: [{ name: 'Mathematics', levels: 'P1 – S6' }, {}, {}], versions: [{ version: 'v3' }, { version: 'v2' }] });

    const csv = subjectTemplateCsv(f, subjects[0], d.byFramework?.uneb.preview.Mathematics).split('\n');
    expect(csv[0]).toBe('Framework,Subject,Category,Grade,Topic');
    expect(csv[1]).toBe('UNEB,Mathematics,STEM,P1,Trigonometry');
    expect(csv).toHaveLength(1 + 13 * 2);
    expect(subjectTemplateCsv(f, subjects[2], undefined).split('\n')).toHaveLength(1 + 8);
    expect(templateFileName(f, subjects[0])).toBe('UNEB-Mathematics-template.csv');
  });
});
