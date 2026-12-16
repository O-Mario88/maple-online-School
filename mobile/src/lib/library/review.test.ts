import type { LibraryItem } from './library';
import {
  REVIEW_CHECKS,
  STAGE_CHECKS,
  STAGES,
  approveLabel,
  checksFor,
  currentReview,
  decidedMessage,
  decisionProblem,
  emptyPlacement,
  mySubmissions,
  placementInput,
  placementLine,
  placementOf,
  placementProblem,
  reviewBadge,
  reviewLine,
  saveAction,
  savedMessage,
  scoreInput,
  stageStep,
  waitsForReview,
} from './review';

const item = (over: Partial<LibraryItem> = {}): LibraryItem => ({
  id: 'a',
  title: 'Cell structure notes',
  description: '',
  content_type: 'notes',
  owner_type: 'institution',
  visibility_scope: 'institution',
  publication_status: 'published',
  moderation_status: '',
  rejection_reason: '',
  file_url: null,
  external_url: 'https://example.org/cells',
  duration_seconds: null,
  language: 'en',
  is_featured: false,
  created_at: '2026-12-06T08:00:00Z',
  updated_at: '2026-12-06T08:00:00Z',
  published_at: null,
  class_level: 27,
  owner_institution: 1,
  subject: 57,
  topic: 9,
  uploaded_by: 7,
  uploader_name: 'Sarah N.',
  subject_name: 'Biology',
  topic_name: 'Cells',
  class_level_name: 'S1',
  cover: null,
  supplementary_topic: '',
  curriculum_version: 'LS-CBC 2020',
  outcomes: [{ id: 3, description: 'Describes the parts of a cell' }],
  review_status: 'published',
  approved: false,
  review: null,
  parts: [],
  companion_book: null,
  review_stage: null,
  stage_reviews: [], views: 0, views_this_month: 0, likes: 0, comments: 0, rating: null, saved: false,
  ...over,
});

describe('reviewBadge', () => {
  it('names each review status in the words of the specification', () => {
    expect(reviewBadge(item({ review_status: 'draft' }))).toEqual({ label: 'Draft', tone: 'neutral' });
    expect(reviewBadge(item({ review_status: 'submitted' }))).toEqual({ label: 'Submitted for Review', tone: 'warning' });
    expect(reviewBadge(item({ review_status: 'changes_requested' }))).toEqual({ label: 'Changes Requested', tone: 'danger' });
    expect(reviewBadge(item({ review_status: 'approved', approved: true }))).toEqual({ label: 'Academically Approved', tone: 'good' });
    expect(reviewBadge(item({ review_status: 'published' }))).toEqual({ label: 'Published', tone: 'info' });
  });
});

describe('placementLine', () => {
  it('reads the class, subject and official topic', () => {
    expect(placementLine(item())).toBe('S1 · Biology · Cells');
  });
  it('marks a supplementary topic apart from official ones', () => {
    expect(placementLine(item({ topic: null, topic_name: '', supplementary_topic: 'Using a microscope' }))).toBe('S1 · Biology · Using a microscope (supplementary topic)');
  });
  it('says when an item is not yet placed', () => {
    expect(placementLine(item({ class_level: null, class_level_name: '', subject: null, subject_name: '', topic: null, topic_name: '' }))).toBe('Not yet placed on the curriculum');
  });
});

describe('placementProblem', () => {
  const placed = { ...emptyPlacement(), classLevel: 27, subject: 57, topic: 9, outcomes: [3] };
  it('asks for a place before an item goes beyond its author', () => {
    expect(placementProblem(emptyPlacement(), 'institution', false)).toBe('Choose the class and subject it is for.');
    expect(placementProblem({ ...placed, topic: null, outcomes: [] }, 'global', false)).toBe('Choose one of the class’s topics, or name a supplementary topic.');
    expect(placementProblem({ ...placed, outcomes: [] }, 'institution', true)).toBe('Choose the learning outcomes it covers.');
    expect(placementProblem({ ...placed, outcomes: [] }, 'institution', false)).toBeNull();
    expect(placementProblem(placed, 'institution', true)).toBeNull();
  });
  it('lets a draft kept to its author wait to be placed', () => {
    expect(placementProblem(emptyPlacement(), 'private', false)).toBeNull();
  });
  it('needs a name for a supplementary topic, of at most 120 characters', () => {
    const extra = { ...placed, topic: null, outcomes: [], supplementary: true };
    expect(placementProblem({ ...extra, supplementaryName: '  ' }, 'institution', false)).toBe('Name the supplementary topic.');
    expect(placementProblem({ ...extra, supplementaryName: 'a'.repeat(121) }, 'institution', false)).toBe('Keep the supplementary topic to 120 characters.');
    expect(placementProblem({ ...extra, supplementaryName: 'Using a microscope' }, 'institution', false)).toBeNull();
  });
});

describe('placementInput and placementOf', () => {
  it('sends an official topic with its outcomes and no supplementary topic', () => {
    expect(placementInput({ ...emptyPlacement(), classLevel: 27, subject: 57, topic: 9, outcomes: [3] })).toEqual({
      class_level: 27,
      subject: 57,
      topic: 9,
      supplementary_topic: '',
      outcomes: [3],
    });
  });
  it('sends a supplementary topic without a topic or outcomes', () => {
    expect(placementInput({ ...emptyPlacement(), classLevel: 27, subject: 57, topic: 9, outcomes: [3], supplementary: true, supplementaryName: ' Microscopes ' })).toEqual({
      class_level: 27,
      subject: 57,
      topic: null,
      supplementary_topic: 'Microscopes',
      outcomes: [],
    });
  });
  it('reads an item’s place back for revising it', () => {
    expect(placementOf(item())).toEqual({ classLevel: 27, subject: 57, topic: 9, outcomes: [3], supplementary: false, supplementaryName: '' });
    expect(placementOf(item({ topic: null, outcomes: [], supplementary_topic: 'Microscopes' }))).toMatchObject({ topic: null, supplementary: true, supplementaryName: 'Microscopes' });
  });
});

describe('decisionProblem', () => {
  const every = REVIEW_CHECKS.map((c) => c.key);
  it('approves only with every check confirmed', () => {
    expect(REVIEW_CHECKS).toHaveLength(9);
    expect(decisionProblem('approve', every.slice(1), '')).toBe('Confirm all 9 checks before approving.');
    expect(decisionProblem('approve', every, '')).toBeNull();
  });
  it('asks for changes only with a note for the author', () => {
    expect(decisionProblem('request_changes', [], '  ')).toBe('Say what the author should change.');
    expect(decisionProblem('request_changes', [], 'Add page numbers.')).toBeNull();
    expect(decisionProblem('request_changes', [], 'a'.repeat(2001))).toBe('Keep the note to 2,000 characters.');
  });
});

describe('reviewLine', () => {
  const review = { reviewed_as: 'school' as const, decision: 'changes_requested' as const, checks: [], note: 'Add page numbers.', reviewer_name: 'Dr. James Mukasa', reviewed_at: '2026-12-06T09:00:00Z', stage: null, score: null };
  it('says who decided, for whom and when', () => {
    expect(reviewLine(review)).toBe('Changes requested by Dr. James Mukasa for the school on Dec 6, 2026.');
    expect(reviewLine({ ...review, decision: 'approved', reviewed_as: 'maple' })).toBe('Approved by Dr. James Mukasa for Maple on Dec 6, 2026.');
  });
});

describe('currentReview', () => {
  const asked = { reviewed_as: 'school' as const, decision: 'changes_requested' as const, checks: [], note: 'Add page numbers.', reviewer_name: 'Dr. James Mukasa', reviewed_at: '2026-12-06T09:00:00Z', stage: null, score: null };
  it('shows the request for changes until the author resubmits', () => {
    expect(currentReview(item({ review_status: 'changes_requested', review: asked }))).toBe(asked);
    expect(currentReview(item({ review_status: 'submitted', review: asked }))).toBeNull();
  });
  it('shows an approval only while the item stays approved', () => {
    const approved = { ...asked, decision: 'approved' as const, note: '' };
    expect(currentReview(item({ review_status: 'published', approved: true, review: approved }))).toBe(approved);
    expect(currentReview(item({ review_status: 'submitted', review: approved }))).toBeNull();
    expect(currentReview(item({ review_status: 'published', review: null }))).toBeNull();
  });
  it('shows a Maple book’s last passed stage while it waits at the next', () => {
    const passed = { ...asked, decision: 'approved' as const, note: 'Outcomes all present.', stage: 'subject_review' as const };
    const waiting = item({ review_status: 'submitted', review_stage: 'quality_assurance', review: passed, stage_reviews: [passed] });
    expect(currentReview(waiting)).toBe(passed);
    expect(currentReview(item({ review_status: 'submitted', review_stage: 'subject_review', stage_reviews: [] }))).toBeNull();
    expect(currentReview(item({ review_status: 'submitted', review_stage: 'subject_review', review: passed, stage_reviews: [passed] }))).toBeNull();
  });
});

describe('waitsForReview', () => {
  it('holds a Maple-wide item for Maple, unless an administrator adds it', () => {
    expect(waitsForReview({ scope: 'global' }, false, [])).toBe(true);
    expect(waitsForReview({ scope: 'global' }, true, [])).toBe(false);
  });
  it('holds every Maple book for its four stages, even an administrator’s', () => {
    expect(waitsForReview({ scope: 'global' }, true, [], true)).toBe(true);
    expect(saveAction({ scope: 'global' }, { editing: false, admin: true, reviewed: [], book: true })).toBe('Submit for Review');
  });
  it('holds a school item only where that school reviews what the author adds', () => {
    expect(waitsForReview({ scope: 'institution', school: 1 }, false, [1])).toBe(true);
    expect(waitsForReview({ scope: 'institution', school: 2 }, false, [1])).toBe(false);
    expect(waitsForReview({ scope: 'private' }, false, [1])).toBe(false);
  });
});

describe('saveAction', () => {
  it('says Submit for Review when the item will wait for a reviewer', () => {
    expect(saveAction({ scope: 'institution', school: 1 }, { editing: false, admin: false, reviewed: [1] })).toBe('Submit for Review');
    expect(saveAction({ scope: 'institution', school: 1 }, { editing: false, admin: false, reviewed: [] })).toBe('Add');
    expect(saveAction({ scope: 'global' }, { editing: false, admin: true, reviewed: [] })).toBe('Add');
  });
  it('resubmits a returned item', () => {
    expect(saveAction({ scope: 'institution', school: 1 }, { editing: true, admin: false, reviewed: [1] })).toBe('Save and Resubmit');
  });
});

describe('savedMessage', () => {
  it('tells the author whether learners see it yet', () => {
    expect(savedMessage(item({ review_status: 'submitted', visibility_scope: 'institution' }))).toBe('“Cell structure notes” is submitted for review. Learners see it once your school approves it.');
    expect(savedMessage(item({ review_status: 'submitted', visibility_scope: 'global' }))).toBe('“Cell structure notes” is submitted for review. Learners see it once Maple approves it.');
    expect(savedMessage(item({ review_status: 'published' }))).toBe('Added “Cell structure notes”.');
    expect(savedMessage(item({ review_status: 'draft', visibility_scope: 'private' }))).toBe('Saved “Cell structure notes” as a draft only you see.');
  });
});

describe('mySubmissions', () => {
  it('lists the author’s items in review, returned ones first, then waiting, then approved', () => {
    const items = [
      item({ id: 'p', review_status: 'published' }),
      item({ id: 's', review_status: 'submitted' }),
      item({ id: 'x', review_status: 'submitted', uploaded_by: 99 }),
      item({ id: 'a', review_status: 'approved', approved: true }),
      item({ id: 'c', review_status: 'changes_requested' }),
    ];
    expect(mySubmissions(items, 7).map((i) => i.id)).toEqual(['c', 's', 'a']);
  });
});

describe('a Maple book’s four stages', () => {
  const book = (over: Partial<LibraryItem> = {}) =>
    item({ content_type: 'textbook', visibility_scope: 'global', publication_status: 'under_review', review_status: 'submitted', review_stage: 'quality_assurance', ...over });
  const quality = STAGE_CHECKS.quality_assurance.map((c) => c.key);

  it('runs subject review, quality assurance, design and layout, then final approval', () => {
    expect(STAGES.map((s) => s.label)).toEqual(['Subject Review', 'Quality Assurance', 'Design and Layout', 'Final Approval']);
    expect(stageStep(book())).toEqual({ number: 2, of: 4, label: 'Quality Assurance' });
    expect(stageStep(item())).toBeNull();
  });

  it('confirms the stage’s own checks, and 6c’s at final approval or for any other item', () => {
    expect(checksFor(book())).toBe(STAGE_CHECKS.quality_assurance);
    expect(checksFor(book({ review_stage: 'final_approval' }))).toBe(REVIEW_CHECKS);
    expect(checksFor(item())).toBe(REVIEW_CHECKS);
  });

  it('passes quality assurance only with every check and a score out of 100', () => {
    expect(decisionProblem('approve', quality.slice(1), '', 'quality_assurance', { conformity: '35', content: '50' })).toBe(
      'Confirm all 7 checks of quality assurance before passing it.',
    );
    expect(decisionProblem('approve', quality, '', 'quality_assurance', { conformity: '', content: '' })).toBe('Score the chapter out of 100 before passing quality assurance.');
    expect(decisionProblem('approve', quality, '', 'quality_assurance', { conformity: '41', content: '50' })).toBe('Score conformity out of 40 and content and presentation out of 60.');
    expect(decisionProblem('approve', quality, '', 'quality_assurance', { conformity: '35', content: '50' })).toBeNull();
    expect(decisionProblem('request_changes', [], 'Fix exercise 3.', 'quality_assurance', { conformity: '', content: '' })).toBeNull();
  });

  it('sends a score only from quality assurance, and only a whole one', () => {
    expect(scoreInput('quality_assurance', { conformity: '35', content: '50' })).toEqual({ score: { conformity: 35, content: 50 } });
    expect(scoreInput('quality_assurance', { conformity: '', content: '' })).toEqual({});
    expect(scoreInput('design_layout', { conformity: '35', content: '50' })).toEqual({});
  });

  it('names the button and the outcome for the stage', () => {
    expect(approveLabel('subject_review')).toBe('Pass Subject Review');
    expect(approveLabel('final_approval')).toBe('Approve and Publish');
    expect(approveLabel(null)).toBe('Approve and Publish');
    expect(decidedMessage(book(), 'approve')).toBe('Passed “Cell structure notes” to design and layout.');
    expect(decidedMessage(book({ review_stage: 'final_approval' }), 'approve')).toBe('Approved “Cell structure notes”. Learners now see it.');
    expect(decidedMessage(book(), 'request_changes')).toBe('Returned “Cell structure notes” to its author at quality assurance.');
    expect(decidedMessage(item(), 'request_changes')).toBe('Asked for changes to “Cell structure notes”. Its author reads your note.');
  });

  it('shows the author where the book stands', () => {
    expect(reviewBadge(book())).toEqual({ label: 'In Quality Assurance', tone: 'warning' });
    expect(reviewBadge(book({ review_status: 'changes_requested', publication_status: 'rejected' }))).toEqual({ label: 'Returned at Quality Assurance', tone: 'danger' });
    expect(savedMessage(book({ review_stage: 'subject_review' }))).toBe('“Cell structure notes” waits at subject review. Learners see it once it passes all four stages.');
  });

  it('says what each stage decided, with the score', () => {
    const scored = {
      reviewed_as: 'maple' as const, decision: 'approved' as const, checks: [], note: '', reviewer_name: 'Grace A.',
      reviewed_at: '2026-12-06T09:00:00Z', stage: 'quality_assurance' as const, score: { conformity: 35, content: 50, total: 85 },
    };
    expect(reviewLine(scored)).toBe('Passed quality assurance by Grace A. on Dec 6, 2026, scored 85 out of 100.');
    expect(reviewLine({ ...scored, decision: 'changes_requested', stage: 'design_layout', score: null })).toBe('Changes requested at design and layout by Grace A. on Dec 6, 2026.');
  });
});
