import { QueryClient } from '@tanstack/react-query';

import { noteVersion, TEACHER_GRADING_KEY, versionRead } from './grading-api';

const page = (...submissions: { id: number; version: number }[]) => ({ submissions });

describe('which mark the page has read', () => {
  it('is the version on the page, and the one just saved after that', () => {
    const client = new QueryClient();
    client.setQueryData([...TEACHER_GRADING_KEY, 'default'], page({ id: 7, version: 1 }, { id: 8, version: 0 }));
    expect(versionRead(client, 7)).toBe(1);
    expect(versionRead(client, 8)).toBe(0);
    noteVersion(client, 7, 2);
    expect(versionRead(client, 7)).toBe(2);
    expect(versionRead(client, 8)).toBe(0);
    client.clear();
  });

  it('is nothing for work the page never read', () => {
    expect(versionRead(new QueryClient(), 7)).toBeUndefined();
  });
});
