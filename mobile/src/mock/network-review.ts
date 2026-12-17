/**
 * Sample data for a teacher's review of the answers to their School Network question (the Dec 2026 Q&A
 * with Learners mockups): the design teacher's "Why do plants need sunlight to grow?" for S3 Science, the
 * question Daniel's learning space shows (mock network-home). 32 of her 40 S3 learners have answered: she
 * has sent feedback on 20 and 12 wait for it; the answers mention her three key concepts 24, 19 and 11
 * times. The seeder stores all of it, writing the answers the page doesn't show so the counts come out
 * (api/cmd/seed-design/qareview.go). Illustrative.
 */
import type { QuestionReview } from '@/lib/network/review';

import { nextAt } from './network-home';

const MINUTE = 60_000;
const minutesAgo = (m: number) => new Date(Date.now() - m * MINUTE).toISOString();

export const questionReview: QuestionReview = {
  id: 'sarah-s3-plants',
  chip: 'S3 Science',
  open: true,
  title: 'Why do plants need sunlight to grow?',
  prompt: 'Write a short explanation in 3–5 sentences.',
  due: nextAt(18),
  private: true,
  picture: require('@/assets/images/mock/net-qa-banner.jpg'),
  keyConcepts: ['Photosynthesis', 'Light energy', 'Chlorophyll'],
  progress: { audience: 40, answered: 32, reviewed: 20, needsFeedback: 12, notAnswered: 8, remindedAt: null },
  insights: [
    { concept: 'Photosynthesis', count: 24, answerIds: ['a-mary', 'a-samuel'] },
    { concept: 'Light energy', count: 19, answerIds: [] },
    { concept: 'Chlorophyll', count: 11, answerIds: ['a-mary'] },
  ],
  answers: [
    {
      id: 'a-grace',
      name: 'Grace N.',
      at: minutesAgo(60),
      ago: '1h ago',
      body: 'Sunlight gives plants the energy to turn water and carbon dioxide into sugar and oxygen.',
      helpful: false,
      feedback: '',
      sent: false,
      files: [],
      draft: 'Good explanation, Grace. What role does chlorophyll play?',
    },
    {
      id: 'a-mary',
      name: 'Mary N.',
      at: minutesAgo(62),
      ago: '1h ago',
      body: 'Plants use sunlight to make their own food through photosynthesis. Chlorophyll in the leaves absorbs light.',
      helpful: true,
      feedback: 'Well explained, Mary. You identified both chlorophyll and photosynthesis.',
      sent: true,
      files: [],
      draft: '',
    },
    {
      id: 'a-samuel',
      name: 'Samuel N.',
      at: minutesAgo(120),
      ago: '2h ago',
      body: 'Plants use sunlight to make their own food through photosynthesis.',
      helpful: true,
      feedback: '',
      sent: false,
      files: [],
      draft: '',
    },
  ],
};
