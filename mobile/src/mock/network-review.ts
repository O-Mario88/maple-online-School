/**
 * Sample data for a teacher's review of the answers to their School Network question: the design teacher's
 * "Why do plants need sunlight to grow?" for S3 Science, the question Daniel's learning space shows (mock
 * network-home), with her learners' answers. Daniel hasn't answered it yet there, so his classmates have.
 * Illustrative.
 */
import type { QuestionReview } from '@/lib/network/review';

import { nextAt } from './network-home';

export const questionReview: QuestionReview = {
  id: 'sarah-s3-plants',
  tag: 'Question (S3 Science)',
  title: 'Why do plants need sunlight to grow?',
  prompt: 'Write a short explanation in 3–5 sentences.',
  answered: 32,
  due: nextAt(18),
  answers: [
    {
      id: 'a-mary',
      name: 'Mary N.',
      ago: '1h ago',
      body: 'Plants use sunlight to make their own food in photosynthesis. The leaves trap light with chlorophyll.',
      helpful: true,
      feedback: 'Well explained — you named chlorophyll and photosynthesis.',
    },
    {
      id: 'a-grace',
      name: 'Grace N.',
      ago: '1h ago',
      body: 'Sunlight gives plants energy to turn water and carbon dioxide into sugar and oxygen.',
      helpful: false,
      feedback: '',
    },
    {
      id: 'a-samuel',
      name: 'Samuel N.',
      ago: '1h ago',
      body: 'Without sunlight a plant cannot make food, so it grows weak and its leaves turn yellow.',
      helpful: false,
      feedback: '',
    },
  ],
};
