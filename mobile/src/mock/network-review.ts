/**
 * Sample data for a teacher's review of the answers to their School Network question: Ms. Achieng's
 * "Why do plants need sunlight to grow?" for P5 Science (the teacher space's first post), with her
 * learners' answers. Illustrative.
 */
import type { QuestionReview } from '@/lib/network/review';

export const questionReview: QuestionReview = {
  id: 'achieng-p5-plants',
  tag: 'Question (P5 Science)',
  title: 'Why do plants need sunlight to grow?',
  prompt: 'Explain in your own words.',
  answered: 24,
  due: null,
  answers: [
    {
      id: 'a-daniel',
      name: 'Daniel O.',
      ago: '40m ago',
      body: 'Plants use sunlight to make their own food. This is called photosynthesis, and it happens in the green leaves.',
      helpful: true,
      feedback: 'Well done, Daniel — you named photosynthesis and where it happens.',
    },
    {
      id: 'a-grace',
      name: 'Grace N.',
      ago: '1h ago',
      body: 'Sunlight gives the plant energy to turn water and air into sugar. Without it the plant gets weak and the leaves turn yellow.',
      helpful: false,
      feedback: '',
    },
    {
      id: 'a-samuel',
      name: 'Samuel N.',
      ago: '1h ago',
      body: 'The leaves have chlorophyll that traps the light. The plant needs the light to grow tall and strong.',
      helpful: false,
      feedback: '',
    },
  ],
};
