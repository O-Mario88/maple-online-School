import { QueryClient } from '@tanstack/react-query';

import { learnerContext, openLearnerContext, setLearnerContext, withLearnerContext } from './learner-context';
import { WORKSPACE_HEADER } from './teacher-workspace';

const API = 'http://localhost:8000';
const named = (path: string, context: 'school' | 'personal' | null) => withLearnerContext(new Request(`${API}${path}`), context).headers.get(WORKSPACE_HEADER);

afterEach(() => setLearnerContext(null));

describe('the learning a learner chose', () => {
  it('is named on what a learner page reads', () => {
    expect(named('/api/v1/learner/home/', 'personal')).toBe('personal');
    expect(named('/api/v1/learner/subjects/', 'school')).toBe('school');
  });

  it('is left out where nothing was chosen, of the list of schools, and of what other people read', () => {
    expect(named('/api/v1/learner/home/', null)).toBeNull();
    expect(named('/api/v1/learner/workspaces/', 'personal')).toBeNull();
    expect(named('/api/v1/teacher/home/', 'personal')).toBeNull();
    expect(named('/api/v1/me/', 'personal')).toBeNull();
  });

  it('is remembered, and every page loads again for it, but not who is signed in or where they learn', async () => {
    const client = new QueryClient();
    client.setQueryData(['me'], { id: 1 });
    client.setQueryData(['learner', 'workspaces'], { schools: [] });
    client.setQueryData(['learner', 'home'], { practice: null });
    await openLearnerContext(client, 'personal');
    expect(learnerContext()).toBe('personal');
    expect(client.getQueryData(['me'])).toEqual({ id: 1 });
    expect(client.getQueryData(['learner', 'workspaces'])).toEqual({ schools: [] });
    expect(client.getQueryData(['learner', 'home'])).toBeUndefined();
    client.clear();
  });
});
