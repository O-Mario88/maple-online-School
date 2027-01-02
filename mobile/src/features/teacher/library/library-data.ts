/**
 * Teach › Library on the Go API: the teacher's Resource Library (GET /api/v1/teacher/library/) mapped onto
 * the shape the approved design draws. Sizes are written as the design writes them (decimal units), dates
 * are days in Kampala, and the design's fixed copy and colours live here so real builds never read the
 * sample module.
 */
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { initialsOf } from '@/features/command/kit/CommandFrame';
import { fileSize } from '@/lib/format/file-size';
import { API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import type { TeacherDest } from '@/lib/teacher-home';

import { type FileVersion, NOT_USED, type UsedIn, versionRows } from './file-versions';
import { libraryDay } from './library-day';

export { libraryDay };

type ApiPage = components['schemas']['TeacherLibraryPage'];
type ApiFile = components['schemas']['TeacherLibraryFile'];
type ApiPerson = components['schemas']['TeacherLibraryPerson'];
export type LibrarySection = ApiPage['place']['section'];

/** A picture: a sample photo, or one the API serves. */
export type LibraryPhoto = number | { uri: string } | undefined;

/** A face: a photo, or a person's initials where they have no photo. */
export type LibraryPicture = LibraryPhoto | { initials: string };

export interface LibraryCategoryTile {
  id: string;
  title: string;
  countLabel: string;
  color: string;
  bg: string;
  icon: IconName;
}

export interface LibraryLeftFolder {
  id: string;
  title: string;
  sub: string;
  color: string;
  active: boolean;
}

export interface LibraryFolderCard {
  id: string;
  title: string;
  filesLabel: string;
  folderColor: string;
  badgeBg: string;
  badgeGlyph: string;
}

export type LibraryFileKind = 'pdf' | 'pptx' | 'docx' | 'png' | 'mp4' | 'xlsx';

export interface LibraryFileCard {
  id: string;
  title: string;
  meta: string;
  date: string;
  kind: LibraryFileKind;
  badgeColor: string;
  badgeText: string;
  videoThumb?: LibraryPhoto;
  videoDuration?: string;
  /** The tile it counts under; the sample's files have none. */
  category?: string;
}

export interface LibrarySelectedFile {
  /** The file's id on the API; the sample's has none. */
  id?: string;
  title: string;
  meta: string;
  type: string;
  subject: string;
  level: string;
  tags: string[];
  description: string;
  sharedFaces: LibraryPicture[];
  sharedExtra: string;
  /** The kind of file it is, as its tile says it. */
  badge: { color: string; text: string };
  /** What the preview sheet shows: its heading, title and first lines. */
  preview: { head: string; title: string; lines: string[] };
  canManage?: boolean;
  favorite?: boolean;
  archived?: boolean;
  /** Newest first. */
  versions?: FileVersion[];
  usedIn?: UsedIn;
}

export interface CoTeachingCollectionCard {
  id: string;
  title: string;
  subtitle: string;
  stats: string;
  color: string;
  icon: IconName;
  faces: readonly LibraryPicture[];
  extraCount?: string;
}

export interface LibraryPopularRow {
  id: string;
  title: string;
  meta: string;
  badgeColor: string;
  badgeText: string;
}

/** What the design draws. */
export interface TeacherLibrary {
  growNav: { label: string; icon: IconName; go: TeacherDest }[];
  storageUsed: string;
  storagePct: number;
  categories: LibraryCategoryTile[];
  leftFolders: LibraryLeftFolder[];
  breadcrumb: string[];
  subFolders: LibraryFolderCard[];
  files: LibraryFileCard[];
  selectedFile: LibrarySelectedFile;
  collections: CoTeachingCollectionCard[];
  popularResources: LibraryPopularRow[];
}

/** The page's fixed copy and colours, the same in the design and on the API. */
export const LIBRARY_COPY = {
  growNav: [
    { label: 'Storefront', icon: 'grid' as IconName, go: '/teach/storefront' as TeacherDest },
    { label: 'Promotions', icon: 'send' as IconName, go: '/teach/storefront' as TeacherDest },
    { label: 'Reviews', icon: 'star' as IconName, go: '/teach/storefront' as TeacherDest },
    { label: 'Library', icon: 'book' as IconName, go: '/teach/library' as TeacherDest },
    { label: 'Co-Teaching', icon: 'people' as IconName, go: '/teach/library' as TeacherDest },
    { label: 'Settings', icon: 'settings' as IconName, go: '/teach/storefront' as TeacherDest },
  ],
  categories: [
    { id: 'all', title: 'All Resources', color: Maple.blue, bg: Maple.blueSelected, icon: 'notes' as IconName },
    { id: 'worksheets', title: 'Worksheets', color: Maple.error, bg: Maple.errorSoft, icon: 'clipboard' as IconName },
    { id: 'past-papers', title: 'Past Papers', color: Maple.blue, bg: Maple.blueSelected, icon: 'book' as IconName },
    { id: 'slides', title: 'Slide Decks', color: Palette.orange600, bg: Maple.warningSoft, icon: 'screen' as IconName },
    { id: 'videos', title: 'Videos', color: Maple.successText, bg: Maple.successSoft, icon: 'play' as IconName },
    { id: 'docs', title: 'Documents', color: Maple.blue, bg: Maple.blueSelected, icon: 'notes' as IconName },
  ],
  sections: [
    { id: 'mine', title: 'My Resources', color: Maple.blue },
    { id: 'shared', title: 'Shared with Me', color: Maple.body },
    { id: 'department', title: 'School Department', color: Maple.warning },
    { id: 'class', title: 'Class Resources', color: Maple.warning },
    { id: 'collections', title: 'Co-Teaching Collections', color: Maple.blue },
    { id: 'favorites', title: 'Favorites', color: Maple.warning },
  ] as { id: LibrarySection; title: string; color: string }[],
  folderColors: { blue: Maple.blue, yellow: Palette.yellow400b } as Record<string, string>,
  badges: {
    notes: { bg: Maple.blue, glyph: '≡' },
    slides: { bg: Palette.orange600, glyph: '▶' },
    pdf: { bg: Maple.error, glyph: 'PDF' },
    revision: { bg: Maple.warning, glyph: '≡' },
  } as Record<string, { bg: string; glyph: string }>,
  kinds: {
    pdf: { color: Maple.error, text: 'PDF' },
    pptx: { color: Palette.orange600, text: 'P' },
    docx: { color: Maple.blue, text: 'W' },
    png: { color: Maple.successText, text: 'IMG' },
    mp4: { color: Maple.blue, text: '▶' },
    xlsx: { color: Maple.successText, text: 'X' },
  } as Record<LibraryFileKind, { color: string; text: string }>,
  collectionColors: { blue: Maple.blue, green: Maple.successText, amber: Maple.warning } as Record<string, string>,
};

const FACES_SHOWN = 3;

/** What a file is called: the title its teacher gave it, ending in the kind of file it is. */
export function shownName(f: { title: string; file_name: string }): string {
  const dot = f.file_name.lastIndexOf('.');
  const ending = dot > 0 ? f.file_name.slice(dot) : '';
  if (!f.title.trim()) return f.file_name;
  return f.title.toLowerCase().endsWith(ending.toLowerCase()) ? f.title : `${f.title}${ending}`;
}

/** A file name over two lines, broken where the design breaks its names. */
export function twoLineName(name: string): string {
  const words = name.split(' ');
  if (words.length < 2) return name;
  const at = words.length === 2 ? 1 : 2;
  return `${words.slice(0, at).join(' ')}\n${words.slice(at).join(' ')}`;
}

function kindOf(fileName: string, mime: string): LibraryFileKind {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pptx' || ext === 'docx' || ext === 'xlsx' || ext === 'pdf' || ext === 'mp4' || ext === 'png') return ext;
  if (mime.startsWith('image/')) return 'png';
  if (mime === 'video/mp4') return 'mp4';
  return 'pdf';
}

function extOf(fileName: string, kind: LibraryFileKind): string {
  const ext = fileName.includes('.') ? fileName.split('.').pop() : '';
  return (ext || kind).toUpperCase();
}

function pictureOf(url: string | null | undefined, base: string): LibraryPhoto {
  if (!url) return undefined;
  return { uri: /^https?:\/\//.test(url) ? url : `${base.replace(/\/+$/, '')}${url}` };
}

function duration(seconds: number | null): string | undefined {
  if (seconds === null || seconds <= 0) return undefined;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function fileCard(f: ApiFile, base: string): LibraryFileCard {
  const kind = kindOf(f.file_name, f.mime);
  const badge = LIBRARY_COPY.kinds[kind];
  return {
    id: f.id,
    title: twoLineName(shownName(f)),
    meta: `${extOf(f.file_name, kind)} • ${fileSize(f.size_bytes)}`,
    date: libraryDay(f.at),
    kind,
    badgeColor: badge.color,
    badgeText: badge.text,
    videoThumb: pictureOf(f.thumb_url, base),
    videoDuration: duration(f.duration_seconds),
    category: f.category,
  };
}

function faces(people: ApiPerson[], base: string): LibraryPicture[] {
  return people.slice(0, FACES_SHOWN).map((p) => pictureOf(p.photo_url, base) ?? { initials: initialsOf(p.name) });
}

function more(total: number, shown: number): string {
  return total > shown ? `+${total - shown}` : '';
}

const NO_FILE: LibrarySelectedFile = {
  id: '',
  title: 'No file chosen',
  meta: '',
  type: '',
  subject: '',
  level: '',
  tags: [],
  description: 'Choose a file to see its details.',
  sharedFaces: [],
  sharedExtra: '',
  badge: { color: Maple.blue, text: '' },
  preview: { head: '', title: '', lines: [] },
  versions: [],
  usedIn: NOT_USED,
};

function selectedFile(s: ApiPage['selected'], base: string): LibrarySelectedFile {
  if (!s) return NO_FILE;
  const kind = kindOf(s.file_name, s.mime);
  const [head = '', title = '', ...lines] = s.preview_lines;
  const shown = faces(s.shared, base);
  return {
    id: s.id,
    title: shownName(s),
    meta: `${extOf(s.file_name, kind)} • ${fileSize(s.size_bytes)} • ${libraryDay(s.at)}`,
    type: s.type_label,
    subject: s.subject,
    level: s.level,
    tags: s.tags,
    description: s.description,
    sharedFaces: shown,
    sharedExtra: more(s.shared.length, shown.length),
    badge: LIBRARY_COPY.kinds[kind],
    preview: { head, title, lines },
    canManage: s.can_manage,
    favorite: s.favorite,
    archived: s.archived,
    versions: versionRows(s.versions),
    usedIn: s.used_in,
  };
}

/** The page as the design draws it, from the API's answer. */
export function libraryFromApi(page: ApiPage, base: string = API_URL): TeacherLibrary {
  const count = (list: { id: string; count: number }[], id: string) => list.find((t) => t.id === id)?.count ?? 0;
  const { storage, place } = page;
  return {
    growNav: LIBRARY_COPY.growNav,
    storageUsed: `${fileSize(storage.used_bytes)} of ${fileSize(storage.quota_bytes)} used`,
    storagePct: storage.quota_bytes > 0 ? Math.min(100, Math.round((storage.used_bytes / storage.quota_bytes) * 100)) : 0,
    categories: LIBRARY_COPY.categories.map((c) => ({ ...c, countLabel: plural(count(page.categories, c.id), 'file') })),
    leftFolders: LIBRARY_COPY.sections.map((sec) => {
      const n = count(page.sections, sec.id);
      return {
        id: sec.id,
        title: sec.title,
        color: sec.color,
        sub: sec.id === 'favorites' ? plural(n, 'item') : plural(n, 'folder'),
        active: !place.trash && place.section === sec.id,
      };
    }),
    breadcrumb: page.crumbs.map((c) => c.label),
    subFolders: page.folders.map((f) => {
      const badge = LIBRARY_COPY.badges[f.badge] ?? LIBRARY_COPY.badges.notes;
      return {
        id: String(f.id),
        title: f.name,
        filesLabel: plural(f.files, 'file'),
        folderColor: LIBRARY_COPY.folderColors[f.color] ?? LIBRARY_COPY.folderColors.yellow,
        badgeBg: badge.bg,
        badgeGlyph: badge.glyph,
      };
    }),
    files: page.files.map((f) => fileCard(f, base)),
    selectedFile: selectedFile(page.selected, base),
    collections: page.collections.map((c) => {
      const shown = faces(c.faces, base);
      return {
        id: String(c.id),
        title: c.title,
        subtitle: 'Shared collection',
        stats: `${plural(c.resources, 'resource')} • ${plural(c.teachers, 'teacher')}`,
        color: LIBRARY_COPY.collectionColors[c.color] ?? Maple.blue,
        icon: c.icon as IconName,
        faces: shown,
        extraCount: more(c.teachers, shown.length) || undefined,
      };
    }),
    popularResources: page.popular.map((f) => {
      const kind = kindOf(f.file_name, f.mime);
      return {
        id: f.id,
        title: shownName(f),
        meta: `${fileSize(f.size_bytes)} • ${libraryDay(f.at)}`,
        badgeColor: LIBRARY_COPY.kinds[kind].color,
        badgeText: LIBRARY_COPY.kinds[kind].text,
      };
    }),
  };
}

/** Where the teacher is in their library; every field empty is the folder they were last in. */
export interface LibraryPlace {
  section?: LibrarySection;
  folder?: number;
  collection?: number;
  trash?: boolean;
  file?: string;
}

type ApiCrumb = components['schemas']['TeacherLibraryCrumb'];
type ApiNamed = components['schemas']['TeacherLibraryNamed'];
type NewFolderHome = Omit<components['schemas']['NewTeacherLibraryFolder'], 'name'>;

/** The place a crumb opens. */
export function placeOfCrumb(c: ApiCrumb): LibraryPlace {
  if (c.folder_id !== undefined) return { folder: c.folder_id };
  if (c.collection_id !== undefined) return { collection: c.collection_id };
  if (c.section) return { section: c.section as LibrarySection };
  return { trash: true };
}

/** Where New Folder puts a folder from the place the teacher is at, or why it can't. */
export function newFolderHome(
  place: ApiPage['place'],
  schools: ApiNamed[],
  classes: ApiNamed[],
): { home: NewFolderHome; label: string } | { problem: string } {
  if (place.folder_id !== null && !place.trash) return { home: { parent_id: place.folder_id }, label: 'this folder' };
  if (place.section === 'department' && !place.trash) {
    const school = schools[0];
    if (!school) return { problem: 'Department folders are for teachers at a school on Maple.' };
    return { home: { section: 'department', institution_id: school.id }, label: school.name };
  }
  if (place.section === 'class' && !place.trash) {
    const cls = classes[0];
    if (!cls) return { problem: 'Make a class first, then its folders.' };
    return { home: { section: 'class', class_space_id: cls.id }, label: cls.name };
  }
  return { home: { section: 'mine' }, label: 'My Resources' };
}
