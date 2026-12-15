import { adaptSchoolRosters, type ApiSchoolRostersResponse, buildErrorRowsCsv, buildTemplateCsv } from './rosters-data';

describe('adaptSchoolRosters', () => {
  const sample: ApiSchoolRostersResponse = {
    institution_id: 1,
    me: {
      name: 'Dr. James Mukasa',
      role: 'School Administrator',
      avatar: '/api/v1/site/assets/school/pp-mary.png',
      initial: 'J',
      notifications: 3,
    },
    audience: 'Students',
    file: { name: 'Primary 4 Students.csv', size: '12,450 KB', rows: 320 },
    mapping: [['First Name', 'First Name']],
    summary: { total: 320, ready: 280, review: 32, duplicates: 8, missing: 0 },
    rows: [
      { id: 10, n: 1, first: 'Daniel', last: 'Okello', cls: 'P4A', dob: '2015-03-12', gender: 'Male', phone: '+256 772 123 456', email: 'daniel@gmail.com', status: 'Ready' },
      { id: 11, n: 2, first: 'Grace', last: 'Akol', cls: 'P4A', dob: '2015-04-02', gender: 'Female', phone: '+256 772 222 333', email: '', status: 'Missing email' },
    ],
    recent: [{ id: 1, name: 'Primary 4 Students.csv', when: 'Today, 10:24 AM', status: 'Completed', detail: '120 records' }],
  };

  it('adapts Go API payload and builds CSV templates & error exports', () => {
    const out = adaptSchoolRosters(sample, 'http://localhost:8088');
    expect(out.me.avatar).toEqual({ uri: 'http://localhost:8088/api/v1/site/assets/school/pp-mary.png' });
    expect(out.roster.rows).toHaveLength(2);
    expect(out.roster.rows[1].status).toBe('Missing email');
    expect(buildTemplateCsv('Student Roster Template')).toContain('First Name,Last Name');
    const errCsv = buildErrorRowsCsv(out.roster.rows);
    expect(errCsv).toContain('Grace');
    expect(errCsv).not.toContain('Daniel');
  });
});
