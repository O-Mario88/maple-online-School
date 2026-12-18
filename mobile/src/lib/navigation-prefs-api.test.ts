import { teacherSidebarRequest } from './navigation-prefs-api';

describe("a school teacher's menu request", () => {
  test('names the school, and a save names the revision it read', () => {
    const read = teacherSidebarRequest('http://api.test', 9);
    expect(read.method).toBe('GET');
    expect(read.url).toBe('http://api.test/api/v1/navigation/sidebar/institution_teacher/?institution_id=9');

    const save = teacherSidebarRequest('http://api.test', 9, { collapsed: false, expanded_groups: ['more'] }, 3);
    expect(save.method).toBe('PUT');
    expect(save.headers.get('If-Match')).toBe('"3"');
  });

  test('a first save names revision 0', () => {
    expect(teacherSidebarRequest('http://api.test', 9, { collapsed: false, expanded_groups: [] }, 0).headers.get('If-Match')).toBe('"0"');
  });
});
