import { QueryClient, QueryObserver } from '@tanstack/react-query';

import { openTeacherWorkspace, setTeacherWorkspace, teacherWorkspace, withTeacherWorkspace, WORKSPACE_HEADER, workspaceToOpen } from './teacher-workspace';

const API = 'http://localhost:8000';

describe('the teacher workspace header', () => {
  afterEach(() => setTeacherWorkspace(null));

  test("a teacher request carries the chosen school", () => {
    const sent = withTeacherWorkspace(new Request(`${API}/api/v1/teacher/class-spaces/`), '7');
    expect(sent.headers.get(WORKSPACE_HEADER)).toBe('7');
  });

  test('the personal workspace is sent as "personal"', () => {
    const sent = withTeacherWorkspace(new Request(`${API}/api/v1/teacher/home/`), 'personal');
    expect(sent.headers.get(WORKSPACE_HEADER)).toBe('personal');
  });

  test('other requests, and the list of workspaces itself, go without it', () => {
    expect(withTeacherWorkspace(new Request(`${API}/api/v1/me/`), '7').headers.get(WORKSPACE_HEADER)).toBeNull();
    expect(withTeacherWorkspace(new Request(`${API}/api/v1/teacher/workspaces/`), '7').headers.get(WORKSPACE_HEADER)).toBeNull();
  });

  test('with no workspace chosen nothing is added', () => {
    expect(withTeacherWorkspace(new Request(`${API}/api/v1/teacher/home/`), null).headers.get(WORKSPACE_HEADER)).toBeNull();
  });

  test('the choice is remembered for the session', () => {
    setTeacherWorkspace('personal');
    expect(teacherWorkspace()).toBe('personal');
  });
});

describe('opening a workspace', () => {
  afterEach(() => setTeacherWorkspace(null));

  test('a page still loading for no workspace loads again for the one opened', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const asked: (string | null)[] = [];
    const observer = new QueryObserver(client, {
      queryKey: ['teacher', 'home'],
      queryFn: async () => {
        const workspace = teacherWorkspace();
        asked.push(workspace);
        await new Promise((resolve) => setTimeout(resolve, 20));
        return workspace;
      },
    });
    const unsubscribe = observer.subscribe(() => {});
    await openTeacherWorkspace(client, '9');
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(asked).toEqual([null, '9']);
    expect(client.getQueryData(['teacher', 'home'])).toBe('9');
    unsubscribe();
    client.clear();
  });

  test('the person and their list of schools are not loaded again', async () => {
    const client = new QueryClient();
    client.setQueryData(['me'], 'me');
    client.setQueryData(['teacher', 'workspaces'], 'schools');
    client.setQueryData(['teacher', 'home'], 'all');
    await openTeacherWorkspace(client, 'personal');
    expect(teacherWorkspace()).toBe('personal');
    expect(client.getQueryState(['me'])?.isInvalidated).toBe(false);
    expect(client.getQueryState(['teacher', 'workspaces'])?.isInvalidated).toBe(false);
    expect(client.getQueryState(['teacher', 'home'])?.isInvalidated).toBe(true);
    client.clear();
  });
});

describe('the workspace a teacher starts in', () => {
  test('the first one, when none is chosen', () => {
    expect(workspaceToOpen(null, ['9', '10', 'personal'])).toBe('9');
  });

  test('none to open while the chosen one is still theirs', () => {
    expect(workspaceToOpen('10', ['9', '10', 'personal'])).toBeNull();
  });

  test("the first again when the chosen one isn't theirs, as after another teacher signs in", () => {
    expect(workspaceToOpen('9', ['14', 'personal'])).toBe('14');
  });

  test('none while their workspaces are still loading', () => {
    expect(workspaceToOpen(null, [])).toBeNull();
  });
});
