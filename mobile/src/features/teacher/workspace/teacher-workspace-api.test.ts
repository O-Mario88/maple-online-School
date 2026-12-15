import { adaptTeacherMe, resolveTeacherAssets } from './teacher-workspace-api';

describe('resolveTeacherAssets', () => {
  it('rewrites teacher site asset paths recursively into expo-image uri objects', () => {
    const out = resolveTeacherAssets(
      {
        avatar: '/api/v1/site/assets/teacher/tutor-sarah.png',
        items: [{ thumb: '/api/v1/site/assets/teacher/c1.jpg', title: 'Quadratics' }],
      },
      'http://localhost:8088/',
    );
    expect(out).toEqual({
      avatar: { uri: 'http://localhost:8088/api/v1/site/assets/teacher/tutor-sarah.png' },
      items: [{ thumb: { uri: 'http://localhost:8088/api/v1/site/assets/teacher/c1.jpg' }, title: 'Quadratics' }],
    });
  });
});

describe('adaptTeacherMe', () => {
  it('adapts API me payload to TeacherMe with resolved Picture avatar', () => {
    const me = adaptTeacherMe(
      { name: 'Ms. Sarah Kimani', avatar: '/api/v1/site/assets/teacher/tutor-sarah.png', notifications: 4, mode: 'Teacher Mode' },
      'http://test-api',
    );
    expect(me).toEqual({
      name: 'Ms. Sarah Kimani',
      avatar: { uri: 'http://test-api/api/v1/site/assets/teacher/tutor-sarah.png' },
      notifications: 4,
      mode: 'Teacher Mode',
    });
  });
});
