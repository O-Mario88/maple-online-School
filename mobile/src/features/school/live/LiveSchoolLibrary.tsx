/**
 * School admin › Library in real builds: the design's own page (LibraryDesk on a desk, LibraryPhone on a phone, each in
 * the school-admin frame) on the school's library from the Go API. The counts, folders, resources, storage and Maple's
 * public library are the API's; the filters, search and folders ask the API; Upload Resource, a resource's options,
 * download and Recommend send to it. Other schools' resources and access requests wait until Maple opens
 * school-to-school sharing. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useEffect, useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { type Admin, LibraryDesk, type LibraryLive, LibraryPhone } from '@/features/school/admin/LibraryViews';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { useLibraryActions, useSchoolLibrary, useSchoolNetwork, useSchoolPublicLibrary, useSchoolRequests } from '@/features/school/library/library-api';
import {
  foldersFromApi,
  networkFromApi,
  nextClass,
  phoneMenuFromCounts,
  publicFromApi,
  queryFromChoices,
  requestFromApi,
  resourceFromApi,
  sharingRows,
  statsFromCounts,
  storageFromApi,
  TYPE_CHOICES,
} from '@/features/school/library/library-data';
import { FiltersSheet, ResourceSheet, UploadSheet } from '@/features/school/library/LibrarySheets';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { librarySchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { toast } from '@/lib/toast';

const TITLE = 'Library';
const SEARCH = 'Search resources, subjects, grades, or keywords...';
const RECENT = 8;
const ALL = 100;
const SEARCH_DELAY_MS = 300;
const TYPES = ['All Resource Types', 'Textbooks', 'Past Papers', 'Lesson Plans', 'Videos'];
const GRADES = ['All Grade Levels', 'Primary', 'Lower Secondary', 'Upper Secondary'];
const SORTS = ['Sort: Latest', 'Sort: A–Z', 'Sort: Most used'];
const CHIPS: Readonly<Record<string, string>> = { All: TYPES[0], Textbooks: 'Textbooks', 'Past Papers': 'Past Papers', 'Lesson Plans': 'Lesson Plans' };
const OPEN_TO_ALL = 'Every Maple school’s library is open to schools at its level, so there is nothing to approve.';

const absolute = (url: string) => (url.startsWith('/') ? API_URL.replace(/\/+$/, '') + url : url);

function Library({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const act = useLibraryActions(school.id);
  const [type, setType] = useState(TYPES[0]);
  const [subject, setSubject] = useState('All Subjects');
  const [grade, setGrade] = useState(GRADES[0]);
  const [dept, setDept] = useState('All Departments');
  const [sort, setSort] = useState(SORTS[0]);
  const [search, setSearch] = useState('');
  const [typed, setTyped] = useState('');
  const [folder, setFolder] = useState<number | undefined>();
  const [limit, setLimit] = useState(RECENT);
  const [open, setOpen] = useState<{ kind: 'upload' | 'filters' } | { kind: 'options'; id: string } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setSearch(typed), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [typed]);
  const [named, setNamed] = useState<{ subjects: { id: number; name: string }[]; departments: { id: number; name: string }[] }>({ subjects: [], departments: [] });
  const query = useMemo(() => ({ ...queryFromChoices({ type, subject, grade, dept, sort, search }, named.subjects, named.departments), folder }), [type, subject, grade, dept, sort, search, named, folder]);
  const page = useSchoolLibrary(school.id, query, limit);
  const p = page.data;
  const pub = useSchoolPublicLibrary(school.id, !!p);
  const network = useSchoolNetwork(school.id, !!p);
  const asked = useSchoolRequests(school.id, !!p);
  if (p && (p.filters.subjects.length !== named.subjects.length || p.share_options.departments.length !== named.departments.length)) {
    setNamed({ subjects: [...p.filters.subjects], departments: [...p.share_options.departments] });
  }
  const person = me.data ? adminMe(me.data, school.id, unread.data ?? 0) : { name: '', role: '', initial: '', notifications: 0 };

  const view = useMemo(() => {
    if (!p) return null;
    const classes = pub.data?.classes ?? p.share_options.classes;
    const publics = (pub.data?.resources ?? []).map((r) => ({ raw: r, ...publicFromApi(r, API_URL, classes) }));
    const library: Admin['library'] = {
      school: p.school.name,
      stats: statsFromCounts(p.counts),
      folders: foldersFromApi(p.folders),
      resources: p.resources.map((r) => resourceFromApi(r, API_URL)),
      publicResources: publics.map((x) => x.resource),
      networkResources: (network.data?.resources ?? []).map((n) => networkFromApi(n, API_URL)),
      requests: (asked.data?.requests ?? []).map(requestFromApi),
      storage: storageFromApi(p.storage),
      sharing: sharingRows(p.share_options.departments),
      phoneMenu: phoneMenuFromCounts(p.counts),
      recommendTo: classes.map((c) => c.name),
    };
    const download = async (id: string, title: string) => {
      const a = await act.download(id);
      if (!a.data) return toast(a.error ?? '');
      try {
        await Linking.openURL(absolute(a.data.url));
      } catch {
        toast(`Could not open “${title}” on this device.`);
      }
    };
    const live: LibraryLive = {
      recommended: Object.fromEntries(publics.filter((x) => x.recommendedTo).map((x) => [x.resource.id, x.recommendedTo as string])),
      recommend: (r) => {
        const raw = publics.find((x) => x.resource.id === r.id)?.raw;
        const to = raw ? nextClass(classes, raw.recommended_to) : undefined;
        if (!raw || !to) return toast('Add your classes first; then recommend Maple’s resources to them.');
        void act.recommend(raw.id, [to.id]).then((a) =>
          toast(a.error ?? `“${r.title}” recommended to ${to.name}. Their learners find it in their library, marked Recommended by your school.`),
        );
      },
      requestAccess: async (r) => {
        const a = await act.requestAccess(r.id);
        toast(a.error ?? `Access approved. “${r.title}” now reaches your classes and their teachers at its level.`);
        return a.data ? String(a.data.id) : undefined;
      },
      reply: (id, text) => void act.reply(Number(id), text).then((a) => a.error && toast(a.error)),
      decide: () => toast(OPEN_TO_ALL),
      upload: () => setOpen({ kind: 'upload' }),
      openFilters: () => setOpen({ kind: 'filters' }),
      options: (r) => setOpen({ kind: 'options', id: r.id }),
      download: (r) => void download(r.id, r.title),
      folder: (name) => {
        const f = p.folders.find((x) => x.name === name);
        const same = f?.id === folder;
        setFolder(same ? undefined : f?.id);
        toast(same ? 'Showing every folder again.' : `Showing ${name}.`);
      },
      viewAll: () => {
        setLimit(ALL);
        toast(`${p.matching.toLocaleString('en-US')} ${p.matching === 1 ? 'resource matches' : 'resources match'} your filters.`);
      },
      share: (title) => toast(`Open a resource’s options (⋯) to share it: ${title}.`),
      manageStorage: () => toast(`Your school has used ${library.storage.used} of ${library.storage.total}. Move files you no longer need to the trash, or ask Maple about more storage.`),
      menu: (title) => {
        const chosen = TYPE_CHOICES[title] ? title : undefined;
        if (chosen) setType(chosen);
        toast(chosen ? `Showing ${title}.` : `${title}: ${library.phoneMenu.find((m) => m.title === title)?.count ?? ''}`);
      },
      filters: {
        type: [type, setType, TYPES],
        subject: [subject, setSubject, ['All Subjects', ...p.filters.subjects.map((s) => s.name)]],
        grade: [grade, setGrade, GRADES],
        dept: [dept, setDept, ['All Departments', ...p.share_options.departments.map((d) => d.name)]],
        sort: [sort, setSort, SORTS],
        search: [typed, setTyped],
      },
      chip: [Object.keys(CHIPS).find((c) => CHIPS[c] === type) ?? 'All', (c) => setType(CHIPS[c] ?? TYPES[0])],
    };
    return { library, live, download };
  }, [p, pub.data, network.data, asked.data, act, type, subject, grade, dept, sort, typed, folder]);

  if (view && p) {
    const Page = wide ? LibraryDesk : LibraryPhone;
    const close = () => setOpen(null);
    const chosen = open?.kind === 'options' ? (p.resources.find((r) => r.id === open.id) ?? null) : null;
    const folders = p.folders.map((f) => ({ id: f.id, name: f.name }));
    return (
      <>
        <Page a={{ me: person, library: view.library }} live={view.live} />
        <UploadSheet visible={open?.kind === 'upload'} folders={folders} act={act} onClose={close} />
        <FiltersSheet visible={open?.kind === 'filters'} filters={view.live.filters} onClose={close} />
        <ResourceSheet
          key={chosen?.id ?? 'none'}
          resource={chosen}
          folders={folders}
          options={p.share_options}
          act={act}
          onDownload={(id, title) => void view.download(id, title)}
          onClose={close}
        />
      </>
    );
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load your school’s library." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : (
    <Loading label="Loading your school’s library" />
  );
  return wide ? (
    <AdminDesk me={person} search={SEARCH} active={TITLE}>
      <PageHead title={TITLE} subtitle="Manage your school's digital textbooks, past papers, lesson plans and teaching resources." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="School digital resources, textbooks, past papers and lesson plans." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: the library of the school the person leads or is librarian of. */
export function LiveSchoolLibrary() {
  const me = useMe();
  const school = me.data ? librarySchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="book" title="For school leaders and librarians" body="Your school's leaders and librarian keep its library here. Teachers find what is shared with them in their Resource Library." />
      </Screen>
    );
  }
  return school ? <Library key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
