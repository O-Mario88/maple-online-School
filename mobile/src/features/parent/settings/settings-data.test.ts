import { adaptParentSettings, type ApiParentSettingsResponse } from './settings-data';

describe('adaptParentSettings', () => {
  const sample: ApiParentSettingsResponse = {
    me: {
      name: 'Mary N.',
      email: 'parent@maple.school',
      phone: '+256 772 345 678',
      mode: 'Parent Mode',
      avatar: '/api/v1/site/assets/parent/pp-mary.png',
      notifications: 3,
      unread_messages: 3,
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
    guardians: [
      {
        id: 0,
        name: 'Mary N. (You)',
        role: 'Parent (Primary)',
        contact: '+256 772 345 678',
        access: 'Full Access',
        you: true,
        verified: true,
        avatar: '/api/v1/site/assets/parent/pp-mary.png',
      },
      {
        id: 11,
        name: 'John O.',
        role: 'Guardian (Father)',
        contact: '+256 772 111 222',
        access: 'View Only',
        you: false,
        verified: true,
        avatar: '/api/v1/site/assets/parent/pp-john.png',
      },
    ],
    preferences: {
      photos: true,
      names: false,
      contact: true,
      digest: true,
      whatsapp_phone: '+256 772 345 678',
      digest_note: 'Weekly digest will be sent every Sunday at 7:00 PM.',
      announcements: true,
      reminders: true,
      grades: true,
      messages: true,
    },
    assets: {
      qr_phone: '/api/v1/site/assets/parent/pp-qr-phone.png',
      whatsapp: '/api/v1/site/assets/parent/consent-whatsapp.png',
      flag: '/api/v1/site/assets/parent/consent-flag-ug.png',
    },
  };

  it('maps API payload to approved ParentSettingsPortalData with resolved asset URLs', () => {
    const out = adaptParentSettings(sample, 'http://localhost:8088');
    expect(out.me.name).toBe('Mary N.');
    expect(out.me.avatar).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/parent/pp-mary.png' });
    expect(out.children).toHaveLength(1);
    expect(out.children[0].avatar).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/parent/pp-daniel.png' });
    expect(out.settings.guardians).toHaveLength(2);
    expect(out.settings.guardians[1].id).toBe(11);
    expect(out.settings.digest.phone).toBe('+256 772 345 678');
    expect(out.settings.qrPhone).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/parent/pp-qr-phone.png' });
    expect(out.settings.account[1].value).toBe('parent@maple.school');
  });
});
