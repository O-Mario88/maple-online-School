/** The inbox as the Go API answers it (GET /api/v1/command/communications/messages/), and a sample answer for tests. */
import type { components } from '@/lib/api/schema';

export type MessagesApi = components['schemas']['CommsPage'];
type ApiThread = MessagesApi['threads'][number];

const thread = (t: Partial<ApiThread> & Pick<ApiThread, 'ref' | 'name' | 'kind' | 'last_at'>): ApiThread => ({
  sub: '',
  icon: '',
  tone: '',
  photo: null,
  verified: false,
  created_at: null,
  created_by: '',
  archived: false,
  muted: false,
  unread: 0,
  mentions: 0,
  preview: '',
  participants: [],
  files: [],
  links: [],
  tasks: [],
  meetings: [],
  messages: [],
  ...t,
});

export const MESSAGES_API: MessagesApi = {
  as_of: '2026-10-26T07:40:00Z',
  figures: { messages: 12842, conversations: 1248, announcements: 86, reach: 42560, broadcasts: 24, open_rate: 78, pending: 187 },
  changes: { messages: 28, conversations: 18, announcements: 42, broadcasts: 33, pending: 15 },
  tabs: { all: 1248, unread: 24, mentions: 18, announcements: 86, broadcasts: 24 },
  threads: [
    thread({
      ref: 't1',
      name: 'Green Valley Academy',
      kind: 'School',
      sub: 'School · 6 members',
      icon: 'people',
      tone: 'blue',
      created_at: '2026-10-09T21:00:00Z',
      created_by: 'Mary N.',
      unread: 3,
      preview: 'Mary: Please review the new lesson plan...',
      last_at: '2026-10-26T07:24:00Z',
      participants: [
        { name: 'Amina Kato', role: 'Global Administrator', photo: '/media/design/comms/pp-mary.png', online: true },
        { name: 'Peter Mwangi', role: 'Teacher', photo: null, online: false },
      ],
      files: [{ name: 'P5_Mathematics_Lesson_Plan.pdf', size: '2.4 MB', kind: 'pdf', shared_on: '2026-10-26' }],
      links: ['maple.school/live/p5-maths-review'],
      tasks: [{ body: 'Review the P5 plan by Friday', by: 'Amina Kato', at: '2026-10-26T07:30:00Z' }],
      meetings: [{ starts_at: '2026-10-27T07:00:00Z', minutes: 45, by: 'Amina Kato', at: '2026-10-26T07:31:00Z' }],
      messages: [
        {
          id: 101,
          by: 'Mary N.',
          at: '2026-10-26T06:12:00Z',
          body: 'Good morning team!',
          mentions: [],
          file: { name: 'P5_Mathematics_Lesson_Plan.pdf', size: '2.4 MB' },
          reactions: [
            { emoji: '👍', who: ['a0', 'Amina Kato'] },
            { emoji: '❤️', who: ['b0'] },
          ],
        },
        { id: 102, by: 'James Ochieng', at: '2026-10-26T06:28:00Z', body: 'This looks good.', mentions: [], file: null, reactions: [] },
      ],
    }),
    thread({
      ref: 't4',
      name: 'Sarah Namulindwa',
      kind: 'Parent',
      sub: 'Parent · Hope International',
      photo: '/media/design/comms/pp-sarah.png',
      unread: 1,
      muted: true,
      preview: 'Thank you for the feedback!',
      last_at: '2026-10-25T14:56:00Z',
      messages: [{ id: 103, by: 'Sarah Namulindwa', at: '2026-10-25T14:56:00Z', body: 'Thank you for the feedback!', mentions: [], file: null, reactions: [] }],
    }),
    thread({
      ref: 't6',
      name: 'Maple Support',
      kind: 'System',
      sub: 'System',
      icon: 'headset',
      tone: 'blue',
      verified: true,
      preview: 'Your refund request has been resolved.',
      last_at: '2026-10-24T14:54:00Z',
    }),
  ],
};
