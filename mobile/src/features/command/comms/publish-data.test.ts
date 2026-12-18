import {
  announcementAttachmentCsv,
  announcementsBooks,
  announcementsCsv,
  type ApiAnnouncementsPage,
  type ApiBroadcastsPage,
  broadcastsBooks,
} from './publish-data';

const SAMPLE_ANN: ApiAnnouncementsPage = {
  now: '2026-10-26T07:40:00Z',
  announcements: [
    {
      n: 1,
      id: 'ann-1',
      title: 'Term 3 Registration is Now Open',
      preview: "Register early to secure your child's place...",
      body: 'Register early.',
      audience: 'Students',
      category: 'Academic',
      category_icon: 'cap',
      status: 'Published',
      date: 'Oct 24, 2026\n10:00 AM',
      published_at: 'Oct 24, 2026, 10:00 AM by Mary N.',
      reach: 12_460,
      engagement: 28,
      clicks: 3520,
      priority: 'High',
      thumb: '/api/v1/site/assets/comms/ann-thumb-1.png',
      attachment: { name: 'Registration_Guide.pdf', size: '1.8 MB' },
    },
  ],
  totals: { all: 86, Published: 72, Scheduled: 6, Draft: 8, Archived: 0 },
  figures: { reach: 42_560 },
  changes: { all: 42, published: 28, scheduled: 100 },
  audience_sizes: { Students: 31_240, Parents: 18_620, Teachers: 3_480, 'School Administrators': 412 },
  ranges: ['Oct 1, 2026 – Oct 31, 2026'],
};

const SAMPLE_BC: ApiBroadcastsPage = {
  now: '2026-10-26T07:40:00Z',
  broadcasts: [
    {
      n: 1,
      id: 'bc-1',
      title: 'Term 3 Registration is Now Open',
      preview: "Register early to secure your child's place...",
      audience: 'Students',
      channels: ['Email', 'SMS'],
      status: 'Sent',
      when: 'Oct 24, 2026\n10:00 AM',
      reach: 12_460,
      open: 88,
      click: 24,
      thumb: '/api/v1/site/assets/comms/ann-thumb-1.png',
    },
  ],
  totals: { all: 124, Scheduled: 18, Sending: 3, Completed: 95, Failed: 8 },
  figures: { messages: 1_200_000, open_rate: 86, click_rate: 24 },
  changes: { all: 28, messages: 42, open_rate: -12, click_rate: 8 },
  audience_sizes: { Students: 31_240, Parents: 18_620, Teachers: 3_480, 'School Administrators': 412 },
  schools: ['Green Valley Academy'],
  templates: [{ title: 'Term registration open', content: 'Registration is open.' }],
  ranges: ['Oct 1, 2026 – Oct 31, 2026'],
};

describe('comms publish adapters', () => {
  it("shows the Announcements tiles' reach and changes from the API", () => {
    const { comms } = announcementsBooks(SAMPLE_ANN, 'http://api');
    expect(comms.announcementStats.map((k) => [k.delta, k.caption])).toEqual([
      ['42%', 'vs. last month'],
      ['28%', 'reach 42,560 users'],
      [undefined, 'not published'],
      ['100%', 'upcoming releases'],
    ]);
  });

  it("shows the Broadcasts tiles' messages, rates and changes from the API", () => {
    const { comms } = broadcastsBooks(SAMPLE_BC, 'http://api');
    expect(comms.broadcastStats.map((k) => [k.value, k.delta, k.down])).toEqual([
      ['124', '28%', undefined],
      ['1.2M', '42%', undefined],
      ['86%', '12%', true],
      ['24%', '8%', undefined],
    ]);
  });

  it('maps Announcements and exports CSVs', () => {
    const { comms } = announcementsBooks(SAMPLE_ANN, 'http://localhost:8088');
    expect(comms.announcements[0].thumb).toBe('http://localhost:8088/api/v1/site/assets/comms/ann-thumb-1.png');
    expect(comms.announcementStats[0].value).toBe('86');
    expect(announcementsCsv(comms.announcements)).toContain('Term 3 Registration is Now Open');
    expect(announcementAttachmentCsv(comms.announcements[0])).toContain('Registration_Guide.pdf');
  });

  it('maps Broadcasts and resolves thumbnails', () => {
    const { comms } = broadcastsBooks(SAMPLE_BC, 'http://localhost:8088');
    expect(comms.broadcasts[0].thumb).toBe('http://localhost:8088/api/v1/site/assets/comms/ann-thumb-1.png');
    expect(comms.broadcastStats[0].value).toBe('124');
    expect(comms.schools).toEqual(['Green Valley Academy']);
  });
});
