/**
 * Teach › Library in real builds: the approved design (TeacherLibraryDesk on a desk, TeacherLibraryPhone on a
 * phone) in its own frame, on the teacher's Resource Library from the Go API. The sections, folders, crumbs,
 * collections and Trash open those places; a file opens on the right; Upload picks a file and keeps it where
 * the teacher is; New Folder and New Collection make them; Open and Download hand out signed links; Share and
 * Manage choose colleagues; the ••• button favourites, trashes or restores the file.
 */
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Body, Button, ErrorText, Loading, useShell } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Space } from '@/constants/maple';
import { Choice, Choices, Input } from '@/features/shared/DesignForm';
import { useFormClasses } from '@/features/teacher/activity-form/form-api';
import { useTeacherMe } from '@/features/teacher/frame/teacher-me';
import { TeacherPage } from '@/features/teacher/frame/TeacherPage';
import { API_URL } from '@/lib/api/client';
import { pickUpload } from '@/lib/pick-file';
import { toast } from '@/lib/toast';

import { useLibraryActions, useLibraryColleagues, useTeacherLibrary } from './library-api';
import { trashWarning, versionRows } from './file-versions';
import { type LibraryPlace, type LibrarySection, libraryFromApi, newFolderHome, placeOfCrumb, shownName } from './library-data';
import { NewVersion } from './NewVersion';
import {
  TEACHER_LIBRARY_REF_WIDTH,
  TeacherLibraryDesk,
  type TeacherLibraryLive,
  TeacherLibraryPhone,
} from './TeacherLibraryViews';

const FILE_TYPES = '.pdf,.docx,.pptx,.xlsx,.png,.jpg,.jpeg,.mp4';

type Dialog = 'folder' | 'collection' | 'share' | 'more' | 'version' | null;

/** Opens a file's link once the API hands it out. */
function follow(link: Promise<string>) {
  void link
    .then((url) => Linking.openURL(/^https?:\/\//.test(url) ? url : `${API_URL.replace(/\/+$/, '')}${url}`))
    .catch((e: unknown) => toast(messageOf(e)));
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

export function LiveResourceLibrary() {
  const [place, setPlace] = useState<LibraryPlace>({});
  const [dialog, setDialog] = useState<Dialog>(null);
  const query = useTeacherLibrary(place);
  const actions = useLibraryActions();
  const classes = useFormClasses().data;
  const { wide } = useShell();
  const person = useTeacherMe();
  const router = useRouter();

  const page = query.data;
  const lib = useMemo(() => (page ? libraryFromApi(page) : null), [page]);
  const selected = page?.selected ?? null;

  const go = useCallback((next: LibraryPlace) => setPlace(next), []);
  const openLink = useCallback(
    (id: string, kind: 'open' | 'download') => {
      if (id) follow(actions.link(id, kind));
      else toast('Choose a file first.');
    },
    [actions],
  );

  const live = useMemo<TeacherLibraryLive | undefined>(() => {
    if (!page) return undefined;
    const here = page.place;
    return {
      openSection: (id) => go({ section: id as LibrarySection }),
      openCrumb: (i) => {
        const crumb = page.crumbs[i];
        if (crumb) go(placeOfCrumb(crumb));
      },
      openFolder: (id) => go({ folder: Number(id) }),
      openCollection: (id) => go({ collection: Number(id) }),
      openTrash: () => go(here.trash ? {} : { trash: true }),
      selectFile: (id) => setPlace((p) => ({ ...p, ...placeOf(here), file: id })),
      newFolder: () => setDialog('folder'),
      newCollection: () => setDialog('collection'),
      paperClasses: classes ?? [],
      upload: async ({ title, type, thumbnail, paper }) => {
        if (!pickUpload) return 'Upload files from Maple on the web for now.';
        const file = await pickUpload(FILE_TYPES);
        if (!file) return null;
        try {
          const done = await actions.upload({
            title,
            contentType: type,
            file,
            thumbnail,
            paper,
            folder: here.folder_id ?? undefined,
            collection: here.collection_id ?? undefined,
          });
          toast(`Uploaded ${shownName(done)}`);
          setPlace((p) => ({ ...p, ...placeOf(here), file: done.id }));
          return null;
        } catch (e) {
          return messageOf(e);
        }
      },
      open: (id) => openLink(id, 'open'),
      download: (id) => openLink(id, 'download'),
      share: () => {
        if (!selected) toast('Choose a file first.');
        else if (!selected.can_manage) toast('Only the teacher who uploaded this file can share it.');
        else setDialog('share');
      },
      openVersion: (version) => {
        if (selected) follow(actions.versionLink(selected.id, version));
      },
      addVersion: () => (pickUpload ? setDialog('version') : toast('Add a version from Maple on the web for now.')),
      libraryReview: () => router.push('/library-review'),
      more: () => (selected ? setDialog('more') : toast('Choose a file first.')),
      filter: () => toast('Choose a file type above to show only those files.'),
      upgradeStorage: () => toast('Every teacher keeps up to 10 GB; more storage isn’t offered yet.'),
    };
  }, [page, classes, selected, go, actions, openLink, router]);

  if (query.isLoading) return <Loading label="Loading your library" />;
  if (!page || !lib || !live) {
    return (
      <View style={styles.message}>
        <Body muted>{query.error ? messageOf(query.error) : 'Your library didn’t load.'}</Body>
        <Button label="Try again" icon="restart" variant="secondary" onPress={() => void query.refetch()} />
      </View>
    );
  }

  const close = () => setDialog(null);
  const sheets = (
    <>
      <FolderSheet visible={dialog === 'folder'} page={page} onClose={close} create={actions.createFolder} />
      <CollectionSheet visible={dialog === 'collection'} onClose={close} create={actions.createCollection} />
      {selected ? (
        <>
          <ShareSheet
            visible={dialog === 'share'}
            onClose={close}
            sharedWith={selected.shared.slice(1).map((p) => p.id)}
            save={(ids) => actions.share(selected.id, ids)}
          />
          {dialog === 'version' && pickUpload ? (
            <NewVersion
              title={shownName(selected)}
              versions={versionRows(selected.versions)}
              used={selected.used_in}
              pick={() => pickUpload!(FILE_TYPES)}
              add={(v) =>
                actions.addVersion(selected.id, v).then(
                  () => {
                    toast(`Added version ${selected.versions.length + 1}.`);
                    return null;
                  },
                  (e: unknown) => messageOf(e),
                )
              }
              onClose={close}
            />
          ) : null}
          <MoreSheet
            warning={trashWarning(selected.used_in)}
            visible={dialog === 'more'}
            onClose={close}
            favorite={selected.favorite}
            archived={selected.archived}
            canManage={selected.can_manage}
            setFavorite={(on) => actions.setFavorite(selected.id, on)}
            trash={() => actions.trash(selected.id).then(() => go(placeOf(page.place)))}
            restore={() => actions.restore(selected.id).then(() => go(placeOf(page.place)))}
          />
        </>
      ) : null}
    </>
  );

  if (!wide) {
    return (
      <>
        <TeacherLibraryPhone lib={lib} me={person} live={live} />
        {sheets}
      </>
    );
  }
  return (
    <>
      <TeacherPage refWidth={TEACHER_LIBRARY_REF_WIDTH}>
        <TeacherLibraryDesk lib={lib} me={person} live={live} />
      </TeacherPage>
      {sheets}
    </>
  );
}

/** The place the page is at, as a request for it. */
function placeOf(p: { section: LibrarySection; folder_id: number | null; collection_id: number | null; trash: boolean }): LibraryPlace {
  if (p.trash) return { trash: true };
  if (p.folder_id !== null) return { folder: p.folder_id };
  if (p.collection_id !== null) return { collection: p.collection_id };
  return { section: p.section };
}

function NameSheet({
  visible,
  title,
  label,
  placeholder,
  action,
  onClose,
  save,
}: {
  visible: boolean;
  title: string;
  label: string;
  placeholder: string;
  action: string;
  onClose: () => void;
  save: (name: string) => Promise<unknown>;
}) {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async () => {
    if (!name.trim()) {
      setProblem(`Enter a ${label.toLowerCase()}.`);
      return;
    }
    try {
      await save(name.trim());
      setName('');
      setProblem(null);
      onClose();
    } catch (e) {
      setProblem(messageOf(e));
    }
  };
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <View style={styles.sheet}>
        <Input label={label} value={name} onChangeText={setName} placeholder={placeholder} />
        {problem ? <ErrorText message={problem} /> : null}
        <Button label={action} icon="check" onPress={submit} />
      </View>
    </Sheet>
  );
}

function FolderSheet({
  visible,
  page,
  onClose,
  create,
}: {
  visible: boolean;
  page: NonNullable<ReturnType<typeof useTeacherLibrary>['data']>;
  onClose: () => void;
  create: ReturnType<typeof useLibraryActions>['createFolder'];
}) {
  const where = newFolderHome(page.place, page.schools, page.classes);
  return (
    <NameSheet
      visible={visible}
      title={'problem' in where ? 'New Folder' : `New Folder in ${where.label}`}
      label="Folder name"
      placeholder="e.g. Algebra Worksheets"
      action="Create Folder"
      onClose={onClose}
      save={async (name) => {
        if ('problem' in where) throw new Error(where.problem);
        const made = await create({ ...where.home, name });
        toast(`Made the folder ${made.name}.`);
      }}
    />
  );
}

function CollectionSheet({
  visible,
  onClose,
  create,
}: {
  visible: boolean;
  onClose: () => void;
  create: ReturnType<typeof useLibraryActions>['createCollection'];
}) {
  return (
    <NameSheet
      visible={visible}
      title="New Co-Teaching Collection"
      label="Collection title"
      placeholder="e.g. O-Level Exam Prep"
      action="Create Collection"
      onClose={onClose}
      save={async (title) => {
        const made = await create({ title });
        toast(`Started the collection ${made.title}.`);
      }}
    />
  );
}

function ShareSheet({
  visible,
  onClose,
  sharedWith,
  save,
}: {
  visible: boolean;
  onClose: () => void;
  sharedWith: number[];
  save: (ids: number[]) => Promise<void>;
}) {
  const colleagues = useLibraryColleagues(visible);
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const picked = chosen ?? sharedWith;
  const toggle = (id: number) => setChosen(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const done = () => {
    setChosen(null);
    setProblem(null);
    onClose();
  };
  const submit = async () => {
    try {
      await save(picked);
      toast(picked.length ? `Shared with ${picked.length} colleague${picked.length === 1 ? '' : 's'}.` : 'Shared with no one.');
      done();
    } catch (e) {
      setProblem(messageOf(e));
    }
  };
  const people = colleagues.data ?? [];
  return (
    <Sheet visible={visible} title="Share with colleagues" onClose={done}>
      <View style={styles.sheet}>
        {colleagues.isLoading ? <Loading label="Loading your colleagues" /> : null}
        {!colleagues.isLoading && people.length === 0 ? (
          <Body muted>Colleagues at your school and in your co-teaching collections appear here.</Body>
        ) : null}
        <Choices multiple>
          {people.map((p) => (
            <Choice key={p.id} label={p.name} on={picked.includes(p.id)} onPress={() => toggle(p.id)} multiple />
          ))}
        </Choices>
        {problem ? <ErrorText message={problem} /> : null}
        <Button label="Save Sharing" icon="share" onPress={submit} />
      </View>
    </Sheet>
  );
}

function MoreSheet({
  warning,
  visible,
  onClose,
  favorite,
  archived,
  canManage,
  setFavorite,
  trash,
  restore,
}: {
  /** What taking the file away does to learners; null when no work uses it. */
  warning: string | null;
  visible: boolean;
  onClose: () => void;
  favorite: boolean;
  archived: boolean;
  canManage: boolean;
  setFavorite: (on: boolean) => Promise<void>;
  trash: () => Promise<void>;
  restore: () => Promise<void>;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const run = (work: () => Promise<void>, note: string) => async () => {
    try {
      await work();
      toast(note);
      setProblem(null);
      onClose();
    } catch (e) {
      setProblem(messageOf(e));
    }
  };
  return (
    <Sheet visible={visible} title="File options" onClose={onClose}>
      <View style={styles.sheet}>
        {archived ? null : (
          <Button
            label={favorite ? 'Remove from Favorites' : 'Add to Favorites'}
            icon="star"
            variant="secondary"
            onPress={run(() => setFavorite(!favorite), favorite ? 'Removed from your favorites.' : 'Added to your favorites.')}
          />
        )}
        {canManage && !archived && warning ? <Body>{warning}</Body> : null}
        {canManage && !archived ? (
          <Button label="Move to Trash" icon="trash" variant="danger" onPress={run(trash, 'Moved to the trash.')} />
        ) : null}
        {canManage && archived ? (
          <Button label="Restore" icon="restart" variant="secondary" onPress={run(restore, 'Restored from the trash.')} />
        ) : null}
        {problem ? <ErrorText message={problem} /> : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  message: { padding: 24, gap: 12 },
  sheet: { gap: Space.sm },
});
