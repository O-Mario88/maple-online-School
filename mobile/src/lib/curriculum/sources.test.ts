import {
  assessmentSourceLine,
  awaitedConstructsLine,
  type AssessmentConstruct,
  constructTopicsByClass,
  guidelineDifference,
  guidelineLine,
  plainNote,
  type SourceDocument,
  sourceCountsLine,
  sourceDetail,
  sourceShelves,
  shelfLine,
  type SubjectAssessment,
} from './sources';

function doc(over: Partial<SourceDocument>): SourceDocument {
  return {
    code: 'x',
    title: 'A document',
    kind: 'syllabus',
    authority: 'NCDC',
    year: null,
    isbn: '',
    status: 'verified',
    subject: '',
    subject_name: '',
    note: '',
    ...over,
  };
}

const biology = doc({ code: 'bio', title: 'Lower Secondary Curriculum: Biology Syllabus', year: 2019, isbn: '978-9970-00-115-6', subject: 'BIO', subject_name: 'Biology' });
const aep2019 = doc({ code: 'aep-19', title: 'AEP Biology', year: 2019, status: 'reference', subject: 'BIO', subject_name: 'Biology', note: 'For out-of-school learners; not the S1–S4 syllabus (NR1).' });
const aep2023 = doc({ code: 'aep-23', title: 'AEP Biology revised', year: 2023, status: 'reference', subject: 'BIO', subject_name: 'Biology', note: 'For out-of-school learners; not the S1–S4 syllabus (NR1).' });
const english = doc({ code: 'eng', title: 'Lower Secondary Curriculum: English Syllabus', status: 'awaiting', subject: 'ENG', subject_name: 'English' });
const framework = doc({ code: 'fw', title: 'Curriculum Framework', kind: 'framework', year: 2019 });
const samples = doc({ code: 'si', title: 'Sample items: Physics', kind: 'sample_items', year: 2022, subject: 'PHY', subject_name: 'Physics' });

describe('sourceShelves', () => {
  it('groups documents by kind in the order a curriculum is built, leaving out empty kinds', () => {
    const shelves = sourceShelves([samples, english, aep2023, biology, framework, aep2019]);
    expect(shelves.map((s) => s.kind)).toEqual(['framework', 'syllabus', 'sample_items']);
    expect(shelves.map((s) => s.label)).toEqual(['Curriculum framework', 'Syllabuses', 'Sample assessment items']);
  });

  it('keeps held, reference and awaited documents apart within a kind', () => {
    const [syllabuses] = sourceShelves([english, aep2019, biology, aep2023]);
    expect(syllabuses.held.map((d) => d.code)).toEqual(['bio']);
    expect(syllabuses.reference.map((d) => d.code)).toEqual(['aep-19', 'aep-23']);
    expect(syllabuses.awaited.map((d) => d.code)).toEqual(['eng']);
  });

  it('names reference and awaited documents by subject, with the year telling editions apart', () => {
    const [syllabuses] = sourceShelves([english, aep2019, aep2023, doc({ code: 'vol', title: 'Teaching Syllabi, Volume 1', status: 'reference', year: 2013 })]);
    expect(syllabuses.referenceLabels).toEqual(['Biology (2019)', 'Biology (2023)', 'Teaching Syllabi, Volume 1 (2013)']);
    expect(syllabuses.awaitedLabels).toEqual(['English']);
  });

  it('names awaited documents that share a subject by their own titles', () => {
    const cre = doc({ code: 'cre', title: 'Lower Secondary Curriculum: Christian Religious Education Syllabus', status: 'awaiting', subject: 'RE', subject_name: 'Religious Education' });
    const ire = doc({ code: 'ire', title: 'Lower Secondary Curriculum: Islamic Religious Education Syllabus', status: 'awaiting', subject: 'RE', subject_name: 'Religious Education' });
    const [syllabuses] = sourceShelves([english, cre, ire]);
    expect(syllabuses.awaitedLabels).toEqual(['English', 'Christian Religious Education', 'Islamic Religious Education']);
  });

  it('says once why the reference documents are held, without the review register codes', () => {
    const [syllabuses] = sourceShelves([aep2019, aep2023]);
    expect(syllabuses.referenceNotes).toEqual(['For out-of-school learners; not the S1–S4 syllabus.']);
  });
});

describe('lines', () => {
  it('counts what is held and awaited', () => {
    expect(sourceCountsLine([biology, aep2019, english])).toBe('2 held · 1 awaited');
    expect(sourceCountsLine([biology])).toBe('1 held');
  });

  it('summarises a shelf', () => {
    const [syllabuses] = sourceShelves([biology, aep2019, aep2023, english]);
    expect(shelfLine(syllabuses)).toBe('1 held · 2 for reference · 1 awaited');
  });

  it('gives a held document its authority, year and ISBN', () => {
    expect(sourceDetail(biology)).toBe('NCDC 2019 · ISBN 978-9970-00-115-6');
    expect(sourceDetail(doc({ year: null }))).toBe('NCDC');
  });

  it('drops review register and phase codes from a note', () => {
    expect(plainNote('Sets the Project Work standards (N4).')).toBe('Sets the Project Work standards.');
    expect(plainNote('Superseded by the 2025 curriculum: reference only (NR5). A 2016 printing is also held.')).toBe(
      'Superseded by the 2025 curriculum: reference only. A 2016 printing is also held.',
    );
  });

  it('cites the document and pages an assessment comes from', () => {
    expect(
      assessmentSourceLine({
        version_label: 'Curriculum 2025',
        status: 'draft',
        pages: '4–11',
        source: { title: 'Assessment Framework for the Advanced Secondary Curriculum', authority: 'NCDC', year: 2026, isbn: '', status: 'verified' },
        subjects: [],
      }),
    ).toBe('Assessment Framework for the Advanced Secondary Curriculum · NCDC 2026 · pp. 4–11');
  });
});

function construct(over: Partial<AssessmentConstruct>): AssessmentConstruct {
  return { id: 1, number: 1, name: 'A construct', other_name: '', description: '', objective: '', pages: '1–4', topics: [], ...over };
}

function subject(over: Partial<SubjectAssessment>): SubjectAssessment {
  return { id: 1, code: 'BIO', name: 'Biology', constructs: 4, papers: 2, guideline: null, constructs_awaited: false, ...over };
}

describe('constructs', () => {
  it('groups a construct’s topics by the class they are taught in, in the order given', () => {
    const c = construct({
      topics: [
        { id: 1, name: 'Cell structure', class: 'S5' },
        { id: 2, name: 'Plant transport', class: 'S5' },
        { id: 3, name: 'Genetics', class: 'S6' },
      ],
    });
    expect(constructTopicsByClass(c)).toEqual([
      { className: 'S5', topics: ['Cell structure', 'Plant transport'] },
      { className: 'S6', topics: ['Genetics'] },
    ]);
    expect(constructTopicsByClass(construct({}))).toEqual([]);
  });

  it('names the guidelines with their constructs and pages', () => {
    const bio = subject({ guideline: { title: 'Biology Assessment Guidelines', constructs: [construct({}), construct({ number: 2 })] } });
    expect(guidelineLine(bio)).toBe('Biology Assessment Guidelines · 2 constructs · pp. 1–4');
    expect(guidelineLine(subject({}))).toBe('');
  });

  it('says when the guidelines give another number of constructs than Table 1', () => {
    const three = [construct({}), construct({ number: 2 }), construct({ number: 3 })];
    const fn = subject({ name: 'Food and Nutrition', constructs: 4, guideline: { title: 'Food and Nutrition Assessment Guidelines', constructs: three } });
    expect(guidelineDifference(fn)).toBe('Table 1 of the Assessment Framework counts 4 constructs; Maple follows the guidelines’ 3.');
    expect(guidelineDifference(subject({ constructs: 3, guideline: { title: 'x', constructs: three } }))).toBeNull();
    expect(guidelineDifference(subject({}))).toBeNull();
  });

  it('lists the subjects whose constructs await their guidelines, with Table 1’s count', () => {
    const subjects = [
      subject({ code: 'GEO', name: 'Geography', constructs: 4, constructs_awaited: true }),
      subject({ code: 'GP', name: 'General Paper', constructs: 2, constructs_awaited: true }),
      subject({ code: 'MUS', name: 'Music' }),
    ];
    expect(awaitedConstructsLine(subjects)).toBe('Geography (4 constructs) · General Paper (2 constructs)');
    expect(awaitedConstructsLine([subject({})])).toBe('');
  });
});
