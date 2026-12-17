import type { components } from '@/lib/api/schema';

import {
  type AnswerReview,
  answerCounts,
  avatarTone,
  filterAnswers,
  initials,
  percentAnswered,
  quickReplies,
  reviewFromApi,
  voiceLength,
  reviewHref,
} from './review';

type ApiReview = components['schemas']['NetQuestionReview'];

const NOW = new Date('2026-12-17T10:00:00Z');

const api: ApiReview = {
  question: {
    id: 1,
    title: 'Why do plants need sunlight to grow?',
    body: 'Write a short explanation in 3–5 sentences.',
    subject: 'Science',
    level_name: 'S3',
    class_name: '',
    status: 'open',
    due_at: '2026-12-17T15:00:00Z',
    answers_visible: 'teacher_only',
    key_concepts: ['Photosynthesis', 'Chlorophyll'],
    picture_url: '/api/v1/media/abc/',
    created_at: '2026-12-17T08:00:00Z',
  },
  progress: { audience: 40, answered: 2, reviewed: 1, needs_feedback: 1, not_answered: 38, reminded_at: null },
  insights: [
    { concept: 'Photosynthesis', count: 2, answers: [5, 6] },
    { concept: 'Chlorophyll', count: 1, answers: [6] },
  ],
  answers: [
    { id: 5, learner_name: 'Grace N.', photo_url: null, body: 'Sunlight and photosynthesis.', helpful: false, feedback: '', feedback_at: null, feedback_draft: 'Good start, Grace.', feedback_files: [], created_at: '2026-12-17T09:00:00Z' },
    { id: 6, learner_name: 'Mary N.', photo_url: null, body: 'Chlorophyll for photosynthesis.', helpful: true, feedback: 'Well explained.', feedback_at: '2026-12-17T09:10:00Z', feedback_draft: '',
      feedback_files: [
        { kind: 'voice', media: 'm1', name: '', url: '/api/v1/media/m1/?sig=1', content_type: 'audio/mp4', duration_ms: 12400 },
        { kind: 'file', media: 'm2', name: 'Leaf notes.pdf', url: '/api/v1/media/m2/?sig=2', content_type: 'application/pdf', duration_ms: null },
      ],
      created_at: '2026-12-17T08:55:00Z' },
  ],
};

const answer = (over: Partial<AnswerReview>): AnswerReview => ({
  id: 'a',
  name: 'Grace N.',
  at: '2026-12-17T09:00:00Z',
  ago: '1h ago',
  body: 'Plants use sunlight.',
  helpful: false,
  feedback: '',
  sent: false,
  files: [],
  draft: '',
  ...over,
});

describe("a teacher's review of the answers to their question", () => {
  it('reads the question, its class progress, the key concepts and each answer from the API', () => {
    const r = reviewFromApi(api, 'http://api.test', NOW);
    expect(r).toMatchObject({
      id: '1',
      chip: 'S3 Science',
      open: true,
      title: 'Why do plants need sunlight to grow?',
      prompt: 'Write a short explanation in 3–5 sentences.',
      due: '2026-12-17T15:00:00Z',
      private: true,
      picture: { uri: 'http://api.test/api/v1/media/abc/' },
      keyConcepts: ['Photosynthesis', 'Chlorophyll'],
      progress: { audience: 40, answered: 2, reviewed: 1, needsFeedback: 1, notAnswered: 38, remindedAt: null },
      insights: [
        { concept: 'Photosynthesis', count: 2, answerIds: ['5', '6'] },
        { concept: 'Chlorophyll', count: 1, answerIds: ['6'] },
      ],
    });
    expect(r.answers[0]).toEqual({ id: '5', name: 'Grace N.', at: '2026-12-17T09:00:00Z', ago: '1h ago', body: 'Sunlight and photosynthesis.', helpful: false, feedback: '', sent: false, files: [], draft: 'Good start, Grace.' });
  });

  it('shows a question without a picture or a level plainly', () => {
    const r = reviewFromApi({ ...api, question: { ...api.question, picture_url: null, level_name: '', status: 'closed', answers_visible: 'open' } }, 'http://api.test', NOW);
    expect(r).toMatchObject({ chip: 'Science', open: false, private: false, picture: null });
  });

  it('gives each learner their initials and a steady colour', () => {
    expect(initials('Grace N.')).toBe('GN');
    expect(initials('Samuel')).toBe('S');
    expect(initials('  ')).toBe('?');
    expect(avatarTone('Grace N.')).toBe(avatarTone('Grace N.'));
    expect(avatarTone('Grace N.')).toBe('purple');
    expect(avatarTone('Mary N.')).toBe('green');
    expect(avatarTone('Samuel N.')).toBe('green');
  });

  it('says what share of the class has answered', () => {
    expect(percentAnswered({ audience: 40, answered: 32, reviewed: 20, needsFeedback: 12, notAnswered: 8, remindedAt: null })).toBe(80);
    expect(percentAnswered({ audience: null, answered: 3, reviewed: 0, needsFeedback: 3, notAnswered: null, remindedAt: null })).toBeNull();
    expect(percentAnswered({ audience: 0, answered: 0, reviewed: 0, needsFeedback: 0, notAnswered: 0, remindedAt: null })).toBe(0);
  });

  it('filters the answers by tab and search, newest or oldest first', () => {
    const list = [
      answer({ id: 'old', at: '2026-12-17T07:00:00Z', feedback: 'Good.', sent: true, body: 'Chlorophyll traps light.' }),
      answer({ id: 'new', at: '2026-12-17T09:30:00Z', name: 'Mary N.', helpful: true }),
      answer({ id: 'mid', at: '2026-12-17T08:00:00Z', name: 'Samuel N.' }),
    ];
    const ids = (xs: readonly AnswerReview[]) => xs.map((x) => x.id);
    expect(ids(filterAnswers(list, 'all', '', 'newest'))).toEqual(['new', 'mid', 'old']);
    expect(ids(filterAnswers(list, 'all', '', 'oldest'))).toEqual(['old', 'mid', 'new']);
    expect(ids(filterAnswers(list, 'needs', '', 'newest'))).toEqual(['new', 'mid']);
    expect(ids(filterAnswers(list, 'reviewed', '', 'newest'))).toEqual(['old']);
    expect(ids(filterAnswers(list, 'helpful', '', 'newest'))).toEqual(['new']);
    expect(ids(filterAnswers(list, 'all', 'samuel', 'newest'))).toEqual(['mid']);
    expect(ids(filterAnswers(list, 'all', 'CHLORO', 'newest'))).toEqual(['old']);
    expect(answerCounts(list)).toEqual({ all: 3, needs: 2, reviewed: 1, helpful: 1 });
  });

  it('offers quick replies that name the learner and ask about a key concept their answer left out', () => {
    expect(quickReplies(answer({ name: 'Grace N.', body: 'Sunlight and photosynthesis.' }), ['Photosynthesis', 'Chlorophyll'])).toEqual([
      'Well explained, Grace.',
      'Good explanation, Grace. What role does chlorophyll play?',
      'Good start, Grace. Can you add an example?',
    ]);
    expect(quickReplies(answer({ name: 'Mary N.', body: 'Chlorophyll for photosynthesis.' }), ['Photosynthesis', 'Chlorophyll'])).toEqual([
      'Well explained, Mary.',
      'Good start, Mary. Can you add an example?',
    ]);
  });

  it('links each question to its review page', () => {
    expect(reviewHref('42')).toBe('/network/questions/42');
  });
});

describe('voice notes and files on feedback', () => {
  it('reads each with a link the app can open, and marks the feedback sent', () => {
    const mary = reviewFromApi(api, 'http://api.test', NOW).answers[1];
    expect(mary.sent).toBe(true);
    expect(mary.files).toEqual([
      { kind: 'voice', media: 'm1', name: '', url: 'http://api.test/api/v1/media/m1/?sig=1', contentType: 'audio/mp4', durationMs: 12400 },
      { kind: 'file', media: 'm2', name: 'Leaf notes.pdf', url: 'http://api.test/api/v1/media/m2/?sig=2', contentType: 'application/pdf', durationMs: null },
    ]);
  });

  it('counts a voice note sent on its own as feedback', () => {
    const voiceOnly = answer({ id: 'v', sent: true, files: [{ kind: 'voice', media: 'm', name: '', url: 'u', contentType: 'audio/mp4', durationMs: 4000 }] });
    expect(answerCounts([voiceOnly, answer({})])).toMatchObject({ reviewed: 1, needs: 1 });
  });

  it('says how long a voice note is', () => {
    expect(voiceLength(12_400)).toBe('0:12');
    expect(voiceLength(75_000)).toBe('1:15');
    expect(voiceLength(null)).toBe('Voice note');
  });
});
