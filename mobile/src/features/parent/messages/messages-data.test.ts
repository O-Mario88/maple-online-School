import { adaptParentMessages, type ApiParentMessagesResponse } from './messages-data';

describe('adaptParentMessages', () => {
  const sample: ApiParentMessagesResponse = {
    me: {
      name: 'Mary N.',
      email: 'parent@maple.school',
      phone: '+256 772 345 678',
      mode: 'Parent Mode',
      avatar: '/api/v1/site/assets/parent/pp-mary.png',
      notifications: 3,
      unread_messages: 2,
    },
    children: [
      {
        id: 'daniel',
        student_user_id: 5,
        name: 'Daniel',
        level: 'O-Level',
        school: 'Maple Online School',
        avatar: '/api/v1/site/assets/parent/pp-daniel.png',
        active_term: 'Term 2, 2026',
      },
    ],
    threads: [
      {
        id: 'sarah',
        kind: 'teacher',
        name: 'Ms. Sarah N.',
        avatar: '/api/v1/site/assets/parent/pp-sarah.png',
        subject: 'Mathematics',
        topic: 'Fractions at home',
        child: 'Daniel (O-Level)',
        preview: 'Great progress...',
        preview_long: 'Great progress this week!',
        time: '10:24 AM',
        unread: 2,
        online: true,
      },
    ],
    messages_by_thread: {
      sarah: [{ id: 1, from: 'teacher', text: 'Hello Mrs. Mary!', time: '10:12 AM' }],
    },
    booking: {
      teacher: 'Ms. Sarah N.',
      types: ['Parent–Teacher Meeting'],
      range: 'Oct 27 – Oct 31, 2026',
      days: [{ dow: 'Tue', date: '28 Oct', year: 2026, slots: ['3:00 PM'] }],
      weeks: [{ range: 'Oct 27 – Oct 31, 2026', days: [{ dow: 'Tue', date: '28 Oct', year: 2026, slots: ['3:00 PM'] }] }],
      modes: [{ key: 'video', label: 'Video Call', icon: 'video' }],
    },
    meetings: [
      {
        id: 7,
        teacher: 'Ms. Sarah N.',
        subject: 'Mathematics',
        child: 'Daniel (O-Level)',
        meeting_type: 'Parent–Teacher Meeting',
        mode: 'video',
        when: 'Tue, 28 Oct 2026 • 3:00 PM',
        status: 'Confirmed',
        avatar: '/api/v1/site/assets/parent/pp-sarah.png',
      },
    ],
    announcements: [
      { id: 1, title: 'Term 2 Assessments Begin', body: 'Starts Monday.', date: '23 Oct 2026', icon: 'clock', tone: 'orange' },
    ],
    teachers: [{ name: 'Ms. Sarah N.', detail: 'Mathematics • Daniel (O-Level)', avatar: '/api/v1/site/assets/parent/pp-sarah.png' }],
    contacts: [{ thread: 'new-9-5', name: 'Hope Atim', detail: 'Head teacher', child: 'Daniel', school: 'Maple Online School', avatar: '', teaches: false }],
  help_art: '/api/v1/site/assets/parent/pp-help-art.png',
  };

  it('maps Go API payload to approved ParentMessagesPortalData with resolved asset URLs', () => {
    const out = adaptParentMessages(sample, 'http://localhost:8088');
    expect(out.messages.threads).toHaveLength(1);
    expect(out.messages.threads[0].topic).toBe('Fractions at home');
    expect(out.messages.threads[0].avatar).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/parent/pp-sarah.png' });
    expect(out.messages.messagesByThread?.sarah).toHaveLength(1);
    expect(out.messages.meetings[0].id).toBe(7);
    expect(out.messages.helpArt).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/parent/pp-help-art.png' });
  });

  it('keeps who wrote each message in a child’s conversation from a teacher’s page', () => {
    const out = adaptParentMessages(
      {
        ...sample,
        messages_by_thread: {
          'dm-4': [
            { id: 1, from: 'child', by: 'Daniel', text: 'Can you help me with fractions?', time: '9:00 AM' },
            { id: 2, from: 'teacher', text: 'Yes, book a time on my page.', time: '9:05 AM' },
            { id: 3, from: 'me', text: 'Thank you.', time: '9:06 AM' },
          ],
        },
      },
      'http://localhost:8088',
    );
    expect(out.messages.messagesByThread?.['dm-4']?.map((m) => [m.from, m.by])).toEqual([
      ['child', 'Daniel'],
      ['teacher', undefined],
      ['me', undefined],
    ]);
  });
});
