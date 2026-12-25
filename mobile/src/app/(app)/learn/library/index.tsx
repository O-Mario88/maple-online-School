import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { type CollectionsApi, LibraryPage, type LibraryStart } from '@/features/learner/library/explore/LibraryPage';
import { MAX_QUERY } from '@/features/learner/library/explore/LibrarySearch';
import type { Hub } from '@/features/learner/library/useShelf';
import { useMe } from '@/lib/auth/auth-context';
import { useMyCurriculum } from '@/lib/classes-hub/queries';
import { useStudyOpened, useStudyPlan } from '@/lib/learner-plan/queries';
import { shelfLevel } from '@/lib/library/hub-from-api';
import type { ShelfBook } from '@/lib/library/hub';
import { LibraryStatus, useLiveLibraryHub } from '@/lib/library/live';
import { useCollectionActions, useCollections, useSaveBook } from '@/lib/library/queries';
import { skillsSummary, type SkillsSummary } from '@/lib/library/readiness';
import { type StudyCard, studyCards } from '@/lib/library/recommend';
import { useLearnerMastery } from '@/lib/mastery/queries';
import { mockData } from '@/lib/mock';
import { useStudyNext } from '@/lib/ops/queries';

const LIBRARY = 'Digital Library';
const firstWord = (name: string | undefined) => name?.trim().split(/\s+/)[0] || undefined;

/** Where a link into the library starts it: a subject, a search, a publisher or a kind of resource the shelf has. */
function useStart(hub: Hub): LibraryStart {
  const params = useLocalSearchParams<{ subject?: string; q?: string; publisher?: string; type?: string }>();
  return {
    subject: hub.subjects.some((x) => x.name === params.subject) ? params.subject : undefined,
    query: typeof params.q === 'string' ? params.q.slice(0, MAX_QUERY) : undefined,
    publisher: hub.filters.publishers.find((x) => x === params.publisher),
    // A kind of resource the shelf has ("E-books"), as the Past Papers side menu links to it.
    type: hub.filters.types.find(([t]) => t === params.type)?.[0],
  };
}

export default function LibraryHubScreen() {
  const mock = useMemo(() => mockData(), []);
  // Real builds draw the library on the API's items (staff tools are on /library-review). Design builds, and the app
  // on the local design database (which loads the same sample shelves from it), draw the sample shelves.
  if (!mock) return <LiveLearnerLibrary />;
  return <SampleLibrary hub={mock.learner.libraryHub} name={mock.learner.learnerHome.name} />;
}

function LiveLearnerLibrary() {
  const live = useLiveLibraryHub();
  const me = useMe().data;
  const curriculum = useMyCurriculum(undefined, me?.role === 'student');
  const save = useSaveBook();
  const learner = me?.role === 'student';
  const plan = useStudyPlan(learner);
  const weak = useStudyNext(learner);
  const opened = useStudyOpened();
  const mastery = useLearnerMastery(undefined, undefined, learner);
  const skills = useMemo(() => (learner && live.hub ? skillsSummary(mastery.data, live.hub.subjects.map((x) => x.name)) : undefined), [learner, live.hub, mastery.data]);
  const kept = useCollections();
  const actions = useCollectionActions();
  const collections = useMemo<CollectionsApi | undefined>(() => (kept.data ? { list: kept.data, ...actions } : undefined), [kept.data, actions]);
  const study = useMemo(() => (live.hub ? studyCards(plan.data, weak.data, new Set(live.hub.books.map((b) => b.id))) : []), [live.hub, plan.data, weak.data]);
  if (!live.hub) return <LibraryStatus pending={live.pending} error={live.error} onRetry={live.retry} />;
  const level = curriculum.data?.grade ? shelfLevel(curriculum.data.grade) : live.hub.ownLevels[0];
  const crumbs = [LIBRARY, curriculum.data?.name, level].filter((c): c is string => Boolean(c));
  return (
    <Ready
      hub={live.hub}
      crumbs={crumbs}
      firstName={learner ? firstWord(me?.full_name) : undefined}
      onSave={(b) => save.mutate({ id: b.id, saved: !b.saved })}
      study={study}
      onStudyOpened={opened}
      collections={collections}
      skills={skills}
    />
  );
}

/** The design build's library: saving marks the sample book on this screen only, as there is no API to keep it. */
function SampleLibrary({ hub, name }: { hub: Hub; name: string }) {
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const shown = useMemo(() => ({ ...hub, books: hub.books.map((b) => (saved.has(b.id) ? { ...b, saved: !b.saved } : b)) }), [hub, saved]);
  const toggle = (b: ShelfBook) => setSaved((was) => (was.has(b.id) ? new Set([...was].filter((id) => id !== b.id)) : new Set([...was, b.id])));
  return <Ready hub={shown} crumbs={[LIBRARY, 'Uganda CBC', hub.ownLevels[0] ?? '']} firstName={firstWord(name)} onSave={toggle} />;
}

interface ReadyProps {
  hub: Hub;
  crumbs: readonly string[];
  firstName?: string;
  onSave: (b: ShelfBook) => void;
  study?: readonly StudyCard[];
  onStudyOpened?: (id: string) => void;
  collections?: CollectionsApi;
  skills?: SkillsSummary;
}

function Ready({ hub, crumbs, firstName, onSave, study, onStudyOpened, collections, skills }: ReadyProps) {
  const start = useStart(hub);
  return (
    <LibraryPage hub={hub} start={start} crumbs={crumbs.filter(Boolean)} firstName={firstName} onSave={onSave} study={study} onStudyOpened={onStudyOpened} collections={collections} skills={skills} />
  );
}
