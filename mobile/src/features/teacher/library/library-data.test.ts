import { fileSize } from '@/lib/format/file-size';

import { libraryDay, libraryFromApi, newFolderHome, placeOfCrumb, shownName, twoLineName } from './library-data';

const base = 'http://api.test';

function file(over: Record<string, unknown> = {}) {
  return {
    id: 'f1',
    title: 'O-Level Maths Past Paper 2023',
    file_name: 'O-Level Maths Past Paper 2023.pdf',
    mime: 'application/pdf',
    content_type: 'mock_exam',
    category: 'past-papers',
    size_bytes: 2_400_000,
    at: '2026-10-12T09:00:00+03:00',
    duration_seconds: null,
    thumb_url: null,
    favorite: false,
    subject: 'Mathematics',
    level: 'Senior 4',
    version: 1,
    front_from: null,
    ...over,
  };
}

function page(over: Record<string, unknown> = {}) {
  return {
    storage: { used_bytes: 3_200_000_000, quota_bytes: 10_000_000_000 },
    categories: [
      { id: 'all', count: 248 },
      { id: 'worksheets', count: 64 },
      { id: 'past-papers', count: 52 },
      { id: 'slides', count: 38 },
      { id: 'videos', count: 28 },
      { id: 'docs', count: 42 },
    ],
    sections: [
      { id: 'mine', count: 12 },
      { id: 'shared', count: 5 },
      { id: 'department', count: 8 },
      { id: 'class', count: 6 },
      { id: 'collections', count: 9 },
      { id: 'favorites', count: 0 },
    ],
    place: { section: 'mine', folder_id: 1, collection_id: null, trash: false },
    crumbs: [{ label: 'My Resources', section: 'mine' }, { label: 'O-Level Mathematics', folder_id: 1 }],
    folders: [
      { id: 2, name: 'Algebra Worksheets', color: 'blue', badge: 'notes', files: 12 },
      { id: 4, name: 'Past Papers 2020–2024', color: 'yellow', badge: 'pdf', files: 24 },
    ],
    files: [
      file(),
      file({
        id: 'f5',
        title: 'Solving Equations Video Lesson',
        file_name: 'Solving Equations Video Lesson.mp4',
        mime: 'video/mp4',
        content_type: 'video',
        category: 'videos',
        size_bytes: 120_000_000,
        duration_seconds: 924,
        thumb_url: '/api/v1/site/assets/teacher-library/teacher-home-live.jpg',
      }),
    ],
    selected: {
      ...file({
        id: 'f9',
        title: 'Functions Worksheet 3',
        file_name: 'Functions Worksheet 3.docx',
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        content_type: 'worksheet',
        category: 'worksheets',
        size_bytes: 420_000,
        at: '2026-10-08T09:00:00+03:00',
      }),
      type_label: 'Worksheet',
      description: 'Practice questions on functions.',
      subject: 'Mathematics',
      level: 'O-Level',
      tags: ['Functions', 'Practice', 'Worksheet'],
      preview_lines: ['O-Level Maths', 'Worksheet 3 – Functions', '1. Given f(x) = 2x + 3, find f(4) and f(−2).'],
      shared: [
        { id: 1, name: 'Sarah N.', photo_url: '/media/sarah' },
        { id: 2, name: 'Daniel', photo_url: '/media/daniel' },
        { id: 3, name: 'Aisha', photo_url: null },
        { id: 4, name: 'Grace Atim', photo_url: null },
        { id: 5, name: 'Emmanuel', photo_url: null },
        { id: 6, name: 'Peter', photo_url: null },
      ],
      can_manage: true,
      archived: false,
      versions: [{ version: 1, file_name: 'Functions Worksheet 3.docx', size_bytes: 420_000, at: '2026-10-08T09:00:00+03:00', what_changed: '', assignments: 0, newest: true }],
      used_in: { assignments: 0, activities: 0, classes: 0 },
    },
    collections: [
      {
        id: 7,
        title: 'Mathematics Department',
        icon: 'people',
        color: 'blue',
        resources: 124,
        teachers: 6,
        faces: [{ id: 1, name: 'Sarah N.', photo_url: '/media/sarah' }],
      },
      { id: 8, title: 'Holiday Learning Pack', icon: 'sparkle', color: 'amber', resources: 32, teachers: 1, faces: [{ id: 1, name: 'Sarah N.', photo_url: null }] },
    ],
    popular: [file({ id: 'f3', title: 'Algebra Worksheet 1', file_name: 'Algebra Worksheet 1.docx', size_bytes: 350_000, at: '2026-10-08T09:00:00+03:00' })],
    trash_count: 0,
    schools: [],
    classes: [],
    ...over,
  } as never;
}

describe('fileSize', () => {
  it('writes sizes as the design does', () => {
    expect(fileSize(350_000)).toBe('350 KB');
    expect(fileSize(2_400_000)).toBe('2.4 MB');
    expect(fileSize(120_000_000)).toBe('120 MB');
    expect(fileSize(3_200_000_000)).toBe('3.2 GB');
    expect(fileSize(10_000_000_000)).toBe('10 GB');
    expect(fileSize(0)).toBe('0 KB');
    expect(fileSize(390)).toBe('1 KB');
  });
});

describe('shownName', () => {
  it('keeps the title the teacher typed, ending in the kind of file it is', () => {
    expect(shownName({ title: 'Audit percentages worksheet', file_name: 'good.pdf' })).toBe('Audit percentages worksheet.pdf');
    expect(shownName({ title: 'Worksheet A.PDF', file_name: 'a.pdf' })).toBe('Worksheet A.PDF');
    expect(shownName({ title: 'Notes', file_name: 'notes' })).toBe('Notes');
    expect(shownName({ title: ' ', file_name: 'good.pdf' })).toBe('good.pdf');
  });
});

describe('libraryDay', () => {
  it('is the day in Kampala', () => {
    expect(libraryDay('2026-10-12T09:00:00+03:00')).toBe('12 Oct 2026');
    expect(libraryDay('2026-09-27T22:30:00Z')).toBe('28 Sep 2026');
  });
});

describe('twoLineName', () => {
  it('breaks a file name where the design does', () => {
    expect(twoLineName('O-Level Maths Past Paper 2023.pdf')).toBe('O-Level Maths\nPast Paper 2023.pdf');
    expect(twoLineName('Algebra Worksheet 1.docx')).toBe('Algebra Worksheet\n1.docx');
    expect(twoLineName('Trigonometry Summary.png')).toBe('Trigonometry\nSummary.png');
    expect(twoLineName('notes.pdf')).toBe('notes.pdf');
  });
});

describe('libraryFromApi', () => {
  const lib = libraryFromApi(page(), base);

  it('shows the storage used and each tile and section count', () => {
    expect(lib.storageUsed).toBe('3.2 GB of 10 GB used');
    expect(lib.storagePct).toBe(32);
    expect(lib.categories.map((c) => c.countLabel)).toEqual(['248 files', '64 files', '52 files', '38 files', '28 files', '42 files']);
    expect(lib.leftFolders.map((f) => `${f.title}: ${f.sub}`)).toEqual([
      'My Resources: 12 folders',
      'Shared with Me: 5 folders',
      'School Department: 8 folders',
      'Class Resources: 6 folders',
      'Co-Teaching Collections: 9 folders',
      'Favorites: 0 items',
    ]);
    expect(lib.leftFolders[0].active).toBe(true);
    expect(lib.breadcrumb).toEqual(['My Resources', 'O-Level Mathematics']);
  });

  it('draws folders and files as the design does', () => {
    expect(lib.subFolders[0]).toMatchObject({ id: '2', title: 'Algebra Worksheets', filesLabel: '12 files', badgeGlyph: '≡' });
    expect(lib.subFolders[1]).toMatchObject({ badgeGlyph: 'PDF', folderColor: '#FCD34D' });
    expect(lib.files[0]).toMatchObject({
      id: 'f1',
      title: 'O-Level Maths\nPast Paper 2023.pdf',
      meta: 'PDF • 2.4 MB',
      date: '12 Oct 2026',
      kind: 'pdf',
      badgeText: 'PDF',
      category: 'past-papers',
    });
    expect(lib.files[1]).toMatchObject({
      kind: 'mp4',
      videoDuration: '15:24',
      videoThumb: { uri: 'http://api.test/api/v1/site/assets/teacher-library/teacher-home-live.jpg' },
    });
  });

  it('gives this device the file to draw a front from only while it has none', () => {
    expect(lib.files[0].drawFrom).toBeUndefined();
    const waiting = libraryFromApi(page({ files: [file({ version: 2, front_from: '/api/v1/library/files/f1/?exp=1&sig=s' })] }), base).files[0];
    expect(waiting).toMatchObject({ version: 2, drawFrom: { uri: 'http://api.test/api/v1/library/files/f1/?exp=1&sig=s', mime: 'application/pdf', bytes: 2_400_000 } });
  });

  it('marks the selected file as the kind it is', () => {
    const open = (page() as unknown as { selected: object }).selected;
    const chosen = (file_name: string, mime: string) => libraryFromApi(page({ selected: { ...open, file_name, mime } }), base).selectedFile.badge.text;
    expect(chosen('Profit and Loss Reader.pdf', 'application/pdf')).toBe('PDF');
    expect(chosen('Cover.png', 'image/png')).toBe('IMG');
    expect(chosen('Worksheet.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('W');
  });

  it('shows the selected file with the first three faces it is shared with and how many more', () => {
    expect(lib.selectedFile).toMatchObject({
      id: 'f9',
      title: 'Functions Worksheet 3.docx',
      meta: 'DOCX • 420 KB • 8 Oct 2026',
      type: 'Worksheet',
      subject: 'Mathematics',
      sharedExtra: '+3',
      canManage: true,
    });
    expect(lib.selectedFile.sharedFaces).toEqual([{ uri: 'http://api.test/media/sarah' }, { uri: 'http://api.test/media/daniel' }, { initials: 'A' }]);
    expect(lib.selectedFile.preview).toEqual({
      head: 'O-Level Maths',
      title: 'Worksheet 3 – Functions',
      lines: ['1. Given f(x) = 2x + 3, find f(4) and f(−2).'],
    });
  });

  it('counts each collection and shows the faces beyond those drawn as a number', () => {
    expect(lib.collections[0]).toMatchObject({ id: '7', stats: '124 resources • 6 teachers', extraCount: '+5', subtitle: 'Shared collection' });
    expect(lib.collections[1]).toMatchObject({ stats: '32 resources • 1 teacher', extraCount: undefined });
    expect(lib.popularFiles?.[0]).toMatchObject({ id: 'f3', title: 'Algebra Worksheet\n1.docx', subject: 'Mathematics', level: 'Senior 4', favorite: false });
  });

  it('says so when no file is chosen', () => {
    const empty = libraryFromApi(page({ selected: null, files: [] }), base);
    expect(empty.selectedFile).toMatchObject({ id: '', title: 'No file chosen', meta: '', sharedFaces: [], sharedExtra: '' });
  });
});

describe('placeOfCrumb', () => {
  it('opens the section, folder or collection a crumb names', () => {
    expect(placeOfCrumb({ label: 'My Resources', section: 'mine' })).toEqual({ section: 'mine' });
    expect(placeOfCrumb({ label: 'O-Level Mathematics', folder_id: 1 })).toEqual({ folder: 1 });
    expect(placeOfCrumb({ label: 'Holiday Learning Pack', collection_id: 8 })).toEqual({ collection: 8 });
    expect(placeOfCrumb({ label: 'Trash' })).toEqual({ trash: true });
  });
});

describe('newFolderHome', () => {
  const where = (place: Record<string, unknown>) => ({ section: 'mine', folder_id: null, collection_id: null, trash: false, ...place }) as never;

  it('makes a folder inside the folder the teacher is in', () => {
    expect(newFolderHome(where({ folder_id: 4 }), [], [])).toEqual({ home: { parent_id: 4 }, label: 'this folder' });
  });

  it('makes a department folder at the teacher’s school and a class folder for their class', () => {
    expect(newFolderHome(where({ section: 'department' }), [{ id: 3, name: 'Kampala Hill School' }], [])).toEqual({
      home: { section: 'department', institution_id: 3 },
      label: 'Kampala Hill School',
    });
    expect(newFolderHome(where({ section: 'class' }), [], [{ id: 9, name: 'S2 Mathematics' }])).toEqual({
      home: { section: 'class', class_space_id: 9 },
      label: 'S2 Mathematics',
    });
  });

  it('says why when there is no school or class to keep it, and otherwise uses My Resources', () => {
    expect(newFolderHome(where({ section: 'department' }), [], [])).toEqual({ problem: 'Department folders are for teachers at a school on Maple.' });
    expect(newFolderHome(where({ section: 'class' }), [], [])).toEqual({ problem: 'Make a class first, then its folders.' });
    expect(newFolderHome(where({ section: 'shared' }), [], [])).toEqual({ home: { section: 'mine' }, label: 'My Resources' });
  });
});
