import { adaptWorkspaceAdmin, type ApiSchoolWorkspaceResponse, resolveWorkspaceAssets } from './workspace-api';

describe('resolveWorkspaceAssets', () => {
  it('rewrites site asset strings recursively into expo-image uri objects', () => {
    const input = {
      avatar: '/api/v1/site/assets/school/sa-crest.png',
      title: 'Riverside Secondary',
      nested: {
        gallery: ['/api/v1/site/assets/school/lib-cover-1.png', 'plain-text'],
        count: 42,
        empty: null,
      },
    };
    const out = resolveWorkspaceAssets(input, 'http://localhost:8088/');
    expect(out).toEqual({
      avatar: { uri: 'http://localhost:8088/api/v1/site/assets/school/sa-crest.png' },
      title: 'Riverside Secondary',
      nested: {
        gallery: [{ uri: 'http://localhost:8088/api/v1/site/assets/school/lib-cover-1.png' }, 'plain-text'],
        count: 42,
        empty: null,
      },
    });
  });
});

describe('adaptWorkspaceAdmin', () => {
  it('attaches shared metadata, resolved me avatar, and module section under propKey', () => {
    const resp: ApiSchoolWorkspaceResponse = {
      institution_id: 1,
      module: 'admissions',
      me: {
        name: 'Dr. James Mukasa',
        role: 'School Administrator',
        avatar: '/api/v1/site/assets/school/sa-sarah.png',
        initial: 'J',
        notifications: 4,
      },
      shared: {
        ROLE_TONE: { Teacher: 'blue' },
        campuses: ['Main Campus'],
      },
      section: {
        title: 'Admissions & Leads',
        hero: '/api/v1/site/assets/school/sa-crest.png',
      },
      live_records: [],
    };
    const adapted = adaptWorkspaceAdmin<{
      me: { name: string; role: string; avatar?: { uri: string }; initial: string; notifications: number };
      ROLE_TONE: Record<string, string>;
      campuses: string[];
      admissionsHub: { title: string; hero: { uri: string } };
    }>(resp, 'admissionsHub', 'http://test-api');

    expect(adapted.me.name).toBe('Dr. James Mukasa');
    expect(adapted.me.avatar).toEqual({ uri: 'http://test-api/api/v1/site/assets/school/sa-sarah.png' });
    expect(adapted.ROLE_TONE).toEqual({ Teacher: 'blue' });
    expect(adapted.campuses).toEqual(['Main Campus']);
    expect(adapted.admissionsHub).toEqual({
      title: 'Admissions & Leads',
      hero: { uri: 'http://test-api/api/v1/site/assets/school/sa-crest.png' },
    });
  });
});
