import { openInWork, trashWarning, versionNote, versionRows } from './file-versions';

const version = (over: Record<string, unknown>) => ({ version: 1, file_name: 'good.pdf', size_bytes: 1200, at: '2026-12-30T09:00:00+03:00', what_changed: '', assignments: 0, newest: false, ...over });
const used = (assignments = 0, activities = 0, classes = 0) => ({ assignments, activities, classes });

describe('the versions of a file', () => {
  it('says when each came, what changed and which are in use', () => {
    const rows = versionRows([
      version({ version: 3, newest: true, what_changed: 'Question 4 had the wrong total.' }),
      version({ version: 2 }),
      version({ assignments: 1 }),
    ]);
    expect(rows.map((r) => [r.version, r.line, r.badge])).toEqual([
      [3, '30 Dec 2026', 'In use'],
      [2, '30 Dec 2026', ''],
      [1, '30 Dec 2026 · used in 1 assignment', 'In use'],
    ]);
    expect(rows[0].changed).toBe('Question 4 had the wrong total.');
  });

  it('offers the new version to the assignments that use the file, and to none when none does', () => {
    expect(openInWork(2, used(1))).toBe('Open version 2 in the 1 assignment that uses it');
    expect(openInWork(3, used(4))).toBe('Open version 3 in the 4 assignments that use it');
    expect(openInWork(2, used(0, 1))).toBeNull();
  });

  it('says what learners will open', () => {
    expect(versionNote(used(1))).toBe('Learners who already handed in keep the version they worked from.');
    expect(versionNote(used(0, 1))).toBe('This file is also in 1 activity, which always opens the newest version.');
    expect(versionNote(used(1, 2, 1))).toBe('Learners who already handed in keep the version they worked from. This file is also in 2 activities and the reading of 1 class, which always open the newest version.');
    expect(versionNote(used())).toBe('The version before this one is kept.');
  });

  it('warns before a file that work uses is taken away, and not otherwise', () => {
    expect(trashWarning(used())).toBeNull();
    expect(trashWarning(used(1))).toMatch(/^Learners use this file in 1 assignment\. It will stop opening/);
    expect(trashWarning(used(2, 1, 3))).toMatch(/in 2 assignments, 1 activity and the reading of 3 classes\./);
  });
});
