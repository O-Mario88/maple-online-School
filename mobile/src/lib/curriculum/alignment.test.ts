import {
  checkedLevelPage,
  checkMappingDraft,
  describeEvent,
  emptyDraft,
  mappingInput,
  mappingParts,
  paperKind,
  mappingPlace,
  reviewLevels,
  STATUS_LABELS,
  statusTone,
  summaryDetail,
  type AlignmentEvent,
  type AlignmentMapping,
  type AlignmentResource,
} from './alignment';
import type { Programme } from './programme';

const chapter: AlignmentMapping = {
  id: 4,
  class_level_id: 8,
  class_name: 'S1',
  subject_id: 3,
  subject_name: 'Biology',
  topic_id: 12,
  topic_name: 'Cells',
  part_kind: 'chapter',
  part_label: 'Chapter 3: Cells',
  pages: '12–30',
  marks: null,
  competencies: [{ id: 1, description: 'Describe a cell' }],
  elements: [],
};

describe('mappings', () => {
  it('names where a mapping sits in the curriculum', () => {
    expect(mappingPlace(chapter)).toBe('S1 · Biology · Cells');
    expect(mappingPlace({ ...chapter, topic_id: null, topic_name: '' })).toBe('S1 · Biology · whole subject');
  });

  it('names the part, its pages and its marks', () => {
    expect(mappingParts(chapter)).toBe('Chapter 3: Cells · pp. 12–30');
    expect(mappingParts({ ...chapter, part_kind: 'whole', part_label: '', pages: '' })).toBe('The whole resource');
    expect(mappingParts({ ...chapter, part_kind: 'question', part_label: 'Question 4', pages: '', marks: 8 })).toBe('Question 4 · 8 marks');
    expect(mappingParts({ ...chapter, part_kind: 'question', part_label: 'Question 1', pages: '3', marks: 1 })).toBe('Question 1 · p. 3 · 1 mark');
  });
});

describe('a mapping draft', () => {
  const ready = { ...emptyDraft(), classId: 8, subjectId: 3 };

  it('needs a class and a subject', () => {
    expect(checkMappingDraft(emptyDraft())).toBe('Choose a class and a subject.');
    expect(checkMappingDraft(ready)).toBeNull();
  });

  it('needs a label for a chapter, section or question', () => {
    expect(checkMappingDraft({ ...ready, partKind: 'chapter', partLabel: '  ' })).toBe('Say which chapter, for example "Chapter 3: Cells".');
    expect(checkMappingDraft({ ...ready, partKind: 'question', partLabel: '' })).toBe('Say which question, for example "Question 4".');
  });

  it('checks pages and marks the way the API does', () => {
    expect(checkMappingDraft({ ...ready, pages: '12-30' })).toBeNull();
    expect(checkMappingDraft({ ...ready, pages: 'twelve' })).toBe('Write pages as a number or a range, such as 12–30.');
    expect(checkMappingDraft({ ...ready, partKind: 'question', partLabel: 'Q4', marks: '0' })).toBe('Marks are a whole number from 1 to 500.');
    expect(checkMappingDraft({ ...ready, partKind: 'question', partLabel: 'Q4', marks: '8.5' })).toBe('Marks are a whole number from 1 to 500.');
  });

  it('becomes the API input, dropping what the part kind does not use', () => {
    expect(mappingInput({ ...ready, topicId: 12, partKind: 'chapter', partLabel: ' Chapter 3 ', pages: '12', marks: '8', competencyIds: [1], elementIds: [5] })).toEqual({
      class_level_id: 8,
      subject_id: 3,
      topic_id: 12,
      part_kind: 'chapter',
      part_label: 'Chapter 3',
      pages: '12',
      marks: null,
      competency_ids: [1],
      element_ids: [5],
    });
    expect(mappingInput({ ...ready, partLabel: 'ignored', marks: '4' })).toMatchObject({ part_kind: 'whole', part_label: '', topic_id: null, marks: null });
    expect(mappingInput({ ...ready, partKind: 'question', partLabel: 'Q4', marks: '4' })).toMatchObject({ marks: 4 });
  });
});

describe('statuses and history', () => {
  it('labels and colours every status, never claiming CBC on its own', () => {
    expect(STATUS_LABELS.unverified).toBe('Unverified');
    expect(statusTone('aligned')).toBe('good');
    expect(statusTone('partially_aligned')).toBe('info');
    expect(statusTone('misclassified')).toBe('danger');
    expect(statusTone('unverified')).toBe('neutral');
  });

  it("names a paper's kind for learners only once a reviewer labelled it", () => {
    expect(paperKind('official_uneb')).toBe('Official UNEB');
    expect(paperKind('legacy')).toBe('Legacy paper');
    expect(paperKind('unclassified')).toBeNull();
  });

  it('says what a resource is in one line', () => {
    const book: AlignmentResource = {
      kind: 'items',
      id: 'a',
      title: 'Biology S1',
      type: 'textbook',
      class_name: 'S1',
      subject_name: 'Biology',
      status: 'unverified',
      paper_label: '',
      mappings: 2,
      reviewed_at: null,
    };
    expect(summaryDetail(book)).toBe('Textbook · S1 · Biology · 2 mappings');
    expect(summaryDetail({ ...book, kind: 'papers', type: 'past_paper', class_name: '', paper_label: 'legacy', mappings: 1 })).toBe(
      'Past paper · Biology · Legacy paper · 1 mapping',
    );
    expect(summaryDetail({ ...book, kind: 'papers', type: 'past_paper', class_name: '', paper_label: 'unclassified', mappings: 0 })).toBe(
      'Past paper · Biology · Not yet labelled · not mapped',
    );
  });

  it('describes each change in the history', () => {
    const at = '2026-12-05T10:00:00Z';
    const e = (action: AlignmentEvent['action'], detail: Record<string, unknown>): AlignmentEvent => ({ action, detail, actor_name: 'Ann', at });
    expect(describeEvent(e('status', { status: 'aligned', was: 'unverified' }))).toBe('Marked Aligned (was Unverified)');
    expect(describeEvent(e('status', { status: 'legacy', was: 'legacy', paper_label: 'legacy' }))).toBe('Marked Legacy · Legacy paper');
    expect(describeEvent(e('mapping_added', { part_kind: 'chapter', part_label: 'Chapter 3' }))).toBe('Mapped Chapter 3');
    expect(describeEvent(e('mapping_added', { part_kind: 'whole', part_label: '' }))).toBe('Mapped the whole resource');
    expect(describeEvent(e('mapping_removed', { part_kind: 'question', part_label: 'Question 4' }))).toBe('Removed the mapping of Question 4');
  });
});

describe('review levels', () => {
  it('lists only the levels with a curriculum version to review against', () => {
    const programme = {
      country: 'UG',
      tracks: [
        {
          id: 1,
          name: 'National',
          rules: [],
          levels: [
            { id: 1, name: 'Primary', curriculum: null, classes: [] },
            { id: 2, name: 'Lower Secondary', curriculum: { short_name: 'Uganda Lower Secondary CBC' }, classes: [] },
          ],
        },
      ],
    } as unknown as Programme;
    expect(reviewLevels(programme)).toEqual([{ id: 2, name: 'Lower Secondary', curriculum: 'Uganda Lower Secondary CBC' }]);
    expect(reviewLevels(undefined)).toEqual([]);
  });
});

describe('checkedLevelPage', () => {
  const good = {
    level: { id: 2, name: 'Lower Secondary', curriculum: { id: 1, name: 'Uganda Lower Secondary CBC', short_name: 'Uganda Lower Secondary CBC' } },
    counts: { aligned: 1 },
    total: 1,
    page: 1,
    page_size: 20,
    resources: [],
  };

  it('passes a whole review page through', () => {
    expect(checkedLevelPage(good)).toBe(good);
  });

  it('refuses an answer without its level or curriculum, so the page shows an error instead of crashing', () => {
    expect(() => checkedLevelPage({ count: 0, results: [] })).toThrow('The review came back incomplete.');
    expect(() => checkedLevelPage({ ...good, level: { id: 2, name: 'Lower Secondary' } })).toThrow('The review came back incomplete.');
    expect(() => checkedLevelPage({ ...good, resources: undefined })).toThrow('The review came back incomplete.');
    expect(() => checkedLevelPage(null)).toThrow('The review came back incomplete.');
  });
});
