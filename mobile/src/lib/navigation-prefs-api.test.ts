import { learnerSidebarRequest, parentSidebarRequest, teacherSidebarRequest } from './navigation-prefs-api';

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

describe("a learner's menu request", () => {
  test('without a school it is the independent context; with one it names the school', () => {
    expect(learnerSidebarRequest('http://api.test', null).url).toBe('http://api.test/api/v1/navigation/sidebar/learner/');
    expect(learnerSidebarRequest('http://api.test', 4).url).toBe('http://api.test/api/v1/navigation/sidebar/learner/?institution_id=4');
  });

  test('a save sends only the menu state and the revision it read', async () => {
    const save = learnerSidebarRequest('http://api.test', null, { collapsed: false, expanded_groups: ['more'] }, 2);
    expect(save.method).toBe('PUT');
    expect(save.headers.get('If-Match')).toBe('"2"');
    expect(JSON.parse(await save.text())).toEqual({ collapsed: false, expanded_groups: ['more'] });
  });
});

describe("a parent's menu request", () => {
  test('has no context in the address: the chosen child travels in the saved state', async () => {
    expect(parentSidebarRequest('http://api.test').url).toBe('http://api.test/api/v1/navigation/sidebar/parent/');
    const save = parentSidebarRequest('http://api.test', { collapsed: false, expanded_groups: [], child: 'student-7' }, 4);
    expect(save.method).toBe('PUT');
    expect(save.headers.get('If-Match')).toBe('"4"');
    expect(JSON.parse(await save.text())).toEqual({ collapsed: false, expanded_groups: [], child: 'student-7' });
  });
});
