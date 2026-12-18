import { QueryClient, QueryObserver } from '@tanstack/react-query';

import { analyticsTarget, openTeacherWorkspace, setTeacherWorkspace, workspaceCapabilities, subscribeTeacherWorkspace, teacherWorkspace, withTeacherWorkspace, WORKSPACE_HEADER, workspaceName, workspaceToOpen } from './teacher-workspace';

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
    expect(client.getQueryData(['teacher', 'home'])).toBeUndefined();
    client.clear();
  });

  test("the last school's rows and counts are cleared, not left showing while the new school loads", async () => {
    const client = new QueryClient();
    client.setQueryData(['teacher', 'class-spaces'], ['Lakeview O-Level Mathematics']);
    client.setQueryData(['navigation', 'institution_teacher', 9], { badges: { ungraded: 4 } });
    await openTeacherWorkspace(client, '10');
    expect(client.getQueryData(['teacher', 'class-spaces'])).toBeUndefined();
    expect(client.getQueryData(['navigation', 'institution_teacher', 9])).toBeUndefined();
    client.clear();
  });
});

describe("the chosen school's capabilities", () => {
  const list = {
    personal: true,
    schools: [
      { id: 9, name: 'Lakeview', capabilities: ['learners.read'] },
      { id: 10, name: 'Kampala Hill', capabilities: ['classes.read', 'assignments.grade'] },
    ],
  };

  test("are the chosen school's own", () => {
    expect(workspaceCapabilities(list, '10')).toEqual(['classes.read', 'assignments.grade']);
    expect(workspaceCapabilities(list, '9')).toEqual(['learners.read']);
  });

  test('are unknown for personal teaching, no choice, an unloaded list or a school not in it', () => {
    expect(workspaceCapabilities(list, 'personal')).toBeNull();
    expect(workspaceCapabilities(list, null)).toBeNull();
    expect(workspaceCapabilities(undefined, '9')).toBeNull();
    expect(workspaceCapabilities(list, '11')).toBeNull();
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

describe('following the chosen workspace', () => {
  afterEach(() => setTeacherWorkspace(null));

  test('the menu hears when the teacher opens another workspace, and stops hearing once it lets go', () => {
    const heard: (string | null)[] = [];
    const stop = subscribeTeacherWorkspace(() => heard.push(teacherWorkspace()));
    setTeacherWorkspace('7');
    setTeacherWorkspace('7');
    setTeacherWorkspace('personal');
    stop();
    setTeacherWorkspace('9');
    expect(heard).toEqual(['7', 'personal']);
  });
});

describe('the name of the workspace', () => {
  const workspaces = { schools: [{ id: 7, name: 'Kampala Hill School', roles: ['class_teacher'] }], personal: true };

  test("a school's workspace is named after the school", () => {
    expect(workspaceName(workspaces, '7')).toBe('Kampala Hill School');
  });

  test('the personal workspace is the independent tutor', () => {
    expect(workspaceName(workspaces, 'personal')).toBe('Independent Tutor');
  });

  test('nothing is named before the workspaces load or one is chosen', () => {
    expect(workspaceName(undefined, '7')).toBeNull();
    expect(workspaceName(workspaces, null)).toBeNull();
    expect(workspaceName(workspaces, '99')).toBeNull();
  });
});

describe('where class analytics opens', () => {
  const lakeview = { id: 3, title: 'O-Level Mathematics', institution: 9 };
  const kampala = { id: 4, title: 'O-Level Mathematics', institution: 10 };
  const kampalaS2 = { id: 5, title: 'S2 Physics', institution: 10 };

  test("a school's one class opens straight away, never the same-named class at another school", () => {
    expect(analyticsTarget([lakeview, kampala], '10')).toEqual({ kind: 'class', id: 4, title: 'O-Level Mathematics' });
    expect(analyticsTarget([kampala, lakeview], '9')).toEqual({ kind: 'class', id: 3, title: 'O-Level Mathematics' });
  });

  test('several classes ask the teacher to choose one', () => {
    expect(analyticsTarget([lakeview, kampala, kampalaS2], '10')).toEqual({ kind: 'choose' });
    expect(analyticsTarget([lakeview, kampala], null)).toEqual({ kind: 'choose' });
  });

  test('no class in the workspace, or personal teaching, shows the empty classes page', () => {
    expect(analyticsTarget([lakeview], '10')).toEqual({ kind: 'none' });
    expect(analyticsTarget([lakeview], 'personal')).toEqual({ kind: 'none' });
    expect(analyticsTarget(undefined, '10')).toEqual({ kind: 'none' });
  });
});
