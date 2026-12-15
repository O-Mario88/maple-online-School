import { adaptSchoolSettings, type ApiSchoolSettingsResponse } from './settings-data';

describe('adaptSchoolSettings', () => {
  const sample: ApiSchoolSettingsResponse = {
    institution_id: 1,
    me: {
      name: 'Dr. James Mukasa',
      role: 'School Administrator',
      avatar: '/api/v1/site/assets/school/pp-mary.png',
      initial: 'J',
      notifications: 3,
    },
    roles: ['Bursar', 'Principal'],
    permission_areas: ['Finance', 'Academic'],
    users: [
      {
        id: 1,
        n: 1,
        name: 'Mary Namaganda',
        email: 'mary@mapleschool.ac.ug',
        role: 'Principal',
        status: 'Active',
        last: 'Today, 10:24 AM',
        avatar: '/api/v1/site/assets/school/pp-mary.png',
      },
    ],
    permissions: {
      Bursar: { Finance: [{ label: 'Manage fee structures', allowed: true }] },
      Principal: { Finance: [{ label: 'Manage fee structures', allowed: true }] },
    },
    plan: {
      name: 'Maple Growth',
      until: 'Renews Dec 10, 2026',
      price: 'UGX 3,500,000 / term',
      students: 486,
      limit: 700,
      features: ['Up to 700 learners'],
      next: 'Dec 10, 2026',
      amount: 'UGX 3,500,000',
      method: 'MTN Mobile Money (****3456)',
    },
    profile: {
      school_name: 'Kampala Hill School',
      curriculum_label: 'UNEB (Uganda National Curriculum)',
      address: 'Plot 12, Kampala Road, Kampala',
      time_zone: 'East Africa Time (UTC+3)',
      languages: 'English, Luganda',
      data_retention: '7 years (Uganda Data Protection Act)',
      payment_method: 'MTN Mobile Money (****3456)',
    },
    log: [
      { id: 1, n: 1, when: 'Oct 18, 10:24 AM', user: 'Mary N.', action: 'Updated student record', detail: 'Daniel Okello (P4A)', ip: '41.220.15.8' },
    ],
    total_users_offset: 18,
    pending_offset: 3,
  };

  it('maps Go API payload to approved SchoolSettingsPageData with resolved avatar URLs', () => {
    const out = adaptSchoolSettings(sample, 'http://localhost:8088');
    expect(out.me.avatar).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/school/pp-mary.png' });
    expect(out.settings.users[0].avatar).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/school/pp-mary.png' });
    expect(out.settings.permissionsByRole?.Bursar?.Finance).toEqual([['Manage fee structures', true]]);
    expect(out.settings.profile?.schoolName).toBe('Kampala Hill School');
  });

  it('gives the phone the settings menu its design shows', () => {
    const out = adaptSchoolSettings(sample, 'http://localhost:8088');
    expect(out.settings.phoneMenu.map((m) => [m.title, m.body])).toEqual([
      ['Users & Roles', 'Manage staff, roles and permissions'],
      ['Subscription & Billing', 'View plan, billing and payment method'],
      ['Audit Log', 'Track all user activities'],
      ['School Profile', 'Update school details and preferences'],
      ['Academic Settings', 'Years, terms, grades and grading'],
      ['Notification Settings', 'Email, SMS and WhatsApp preferences'],
      ['Integrations', 'Connect payment, accounting and more'],
    ]);
  });
});
