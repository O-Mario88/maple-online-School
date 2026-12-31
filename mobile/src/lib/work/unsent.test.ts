import { anyUnsent, clearUnsent, dropUnsent, keepUnsent, readUnsent } from './unsent';
import { openUnsent } from './unsent-shared';

const mockDisk = new Map<string, string>();
let mockBroken = false;
jest.mock('expo-file-system', () => {
  const join = (parts: readonly (string | { path: string })[]) => parts.map((p) => (typeof p === 'string' ? p : p.path)).join('/');
  class Directory {
    path: string;
    constructor(...parts: (string | { path: string })[]) {
      this.path = join(parts);
    }
    get exists() {
      return [...mockDisk.keys()].some((k) => k.startsWith(`${this.path}/`));
    }
    create() {}
    list() {
      return [...mockDisk.keys()].filter((k) => k.startsWith(`${this.path}/`)).map((k) => ({ name: k.slice(this.path.length + 1) }));
    }
    delete() {
      [...mockDisk.keys()].filter((k) => k.startsWith(`${this.path}/`)).forEach((k) => mockDisk.delete(k));
    }
  }
  class File {
    path: string;
    constructor(...parts: (string | { path: string })[]) {
      this.path = join(parts);
    }
    get exists() {
      return mockDisk.has(this.path);
    }
    create() {}
    write(text: string) {
      if (mockBroken) throw new Error('disk full');
      mockDisk.set(this.path, text);
    }
    textSync() {
      return mockDisk.get(this.path) ?? '';
    }
    delete() {
      mockDisk.delete(this.path);
    }
  }
  return { Directory, File, Paths: { document: 'documents' } };
});

describe('words kept on the device until Maple has them', () => {
  beforeEach(() => {
    mockDisk.clear();
    mockBroken = false;
    openUnsent();
  });

  it('come back to the person who wrote them, and to nobody else on a shared device', () => {
    keepUnsent(7, 'activity.class-49.103', { task: 'Choose maize or beans' });
    expect(readUnsent(7, 'activity.class-49.103')).toEqual({ task: 'Choose maize or beans' });
    expect(readUnsent(8, 'activity.class-49.103')).toBeNull();
    expect(readUnsent(7, 'activity.class-49.104')).toBeNull();
  });

  it('go once Maple has them', () => {
    keepUnsent(7, 'a', 'words');
    dropUnsent(7, 'a');
    expect(readUnsent(7, 'a')).toBeNull();
  });

  it('say whether anything of theirs is still only here', () => {
    expect(anyUnsent()).toBe(false);
    keepUnsent(7, 'a', 'words');
    expect([anyUnsent(), anyUnsent(7), anyUnsent(8), anyUnsent(70)]).toEqual([true, true, false, false]);
  });

  it('all go when someone signs out', () => {
    keepUnsent(7, 'a', 'words');
    keepUnsent(8, 'b', 'words');
    clearUnsent();
    expect(mockDisk.size).toBe(0);
    // A page that closes after signing out keeps nothing; the next sign-in may.
    expect(keepUnsent(7, 'a', 'words')).toBe(false);
    openUnsent();
    expect(keepUnsent(8, 'a', 'words')).toBe(true);
  });

  it('never stop the work: a full or damaged store is only no copy', () => {
    mockBroken = true;
    expect(keepUnsent(7, 'a', 'words')).toBe(false);
    mockBroken = false;
    keepUnsent(7, 'a', 'words');
    [...mockDisk.keys()].forEach((k) => mockDisk.set(k, '{half'));
    expect(readUnsent(7, 'a')).toBeNull();
  });

  it('a name can never reach outside its own folder', () => {
    keepUnsent(7, '../../keys', 'words');
    expect([...mockDisk.keys()].every((k) => !k.includes('..'))).toBe(true);
  });
});
