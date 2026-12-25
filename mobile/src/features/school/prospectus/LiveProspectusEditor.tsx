/**
 * School admin › Edit School Prospectus in real builds: the design (ProspectusViews) on the school's draft from the
 * Go API. Changes are saved one after another as they are made; Maple reviews what is submitted.
 */
import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { Button, EmptyState, ErrorText, Loading, useShell } from '@/components/ui';
import { downloadPath, openPath, pickFiles, postFile } from '@/features/learner/exams/apply/documentFiles';
import { AdmissionsSchool, attempt, FAILED, sayWhy, useAdminPerson } from '@/features/school/exams/live';
import { api, API_URL } from '@/lib/api/client';
import type { SchoolRef } from '@/lib/roles';
import { toast } from '@/lib/toast';

import { createDraft, Refused, type SaveState } from './draft';
import { type ContentToSend, FILE_RULES, fileRefusal, type ProspectusEditorInput } from './prospectusEditor';
import type { Upload } from './ProspectusSheets';
import { PROSPECTUS_TITLE, ProspectusEditorDesk, ProspectusEditorPhone, ProspectusFrame, type ProspectusLive } from './ProspectusViews';

const ZIP = '.zip';
const reason = (e: unknown) => (e instanceof Error && e.message ? e.message : FAILED);
const detail = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? FAILED;

async function load(school: number): Promise<ProspectusEditorInput> {
  const { data, error } = await api.GET('/api/v1/schools/{school}/prospectus/', { params: { path: { school } } });
  if (error || !data) throw new Error(FAILED);
  return data;
}

async function put(school: number, revision: number, content: ContentToSend): Promise<ProspectusEditorInput> {
  const { data, error, response } = await api.PUT('/api/v1/schools/{school}/prospectus/', { params: { path: { school } }, body: { revision, content } });
  if (!data) throw new Refused(response.status, detail(error));
  return data;
}

/** Chooses a file for its use and sends it to Maple's store. */
const upload: Upload = async (use) => {
  const { types, kind } = FILE_RULES[use];
  try {
    const [picked] = await pickFiles(false, types);
    if (!picked) return null;
    // Some browsers give a ZIP no type, or one of its own.
    const file = use === 'resource' && picked.name.toLowerCase().endsWith(ZIP) ? { ...picked, type: 'application/zip' } : picked;
    const refusal = fileRefusal(use, file);
    if (refusal) return refusal;
    const { id } = (await postFile(`/api/v1/media/?kind=${kind}`, {}, file)) as { id: string };
    return { id, name: file.name, type: file.type, size: file.size ?? 0, uri: file.uri };
  } catch (e) {
    return reason(e);
  }
};

function useEditor(school: number, first: ProspectusEditorInput) {
  const [drawn, setDrawn] = useState<{ doc: ProspectusEditorInput; state: SaveState }>({ doc: first, state: 'saved' });
  const [draft] = useState(() =>
    createDraft(first, {
      put: (revision, content) => put(school, revision, content),
      load: () => load(school),
      changed: (doc, state) => setDrawn({ doc, state }),
    }),
  );
  // Whatever was typed last is saved when the page is left.
  useEffect(() => () => void draft.flush(), [draft]);
  const actions = useMemo<Omit<ProspectusLive, 'state'>>(() => {
    const path = { school };
    /** An edit made without a form says why it was refused in a message. */
    const say = async (refused: Promise<string>) => {
      const why = await refused;
      if (why) toast(why);
      return why;
    };
    return {
      apiUrl: API_URL,
      edit: (change) => say(draft.edit(change)),
      type: draft.type,
      retry: () => void say(draft.flush()),
      upload,
      changeCover: async () => {
        const f = await upload('photo');
        if (typeof f === 'string') toast(f);
        else if (f) await say(draft.edit((c) => ({ ...c, cover: `media:${f.id}`, cover_url: f.uri })));
      },
      sendResults: async (results, media) => {
        const refused = await attempt(() => api.POST('/api/v1/schools/{school}/profile/results/', { params: { path }, body: { ...results, media } }));
        if (refused) return refused;
        await draft.reload().catch(sayWhy);
        toast('Sent to Maple. The results appear on your profile once Maple has checked them.');
        return '';
      },
      open: (url, name) => void openPath(url, name).catch(sayWhy),
      download: (url, name) => void downloadPath(url, name).catch(sayWhy),
      openProfile: () => router.push('/admin/school-profile' as Href),
      preview: async () => {
        if (await say(draft.flush())) return null;
        const { data, error } = await api.GET('/api/v1/schools/{school}/prospectus/preview/', { params: { path } });
        if (!data) toast(detail(error));
        return data ?? null;
      },
      submit: async () => {
        if (await say(draft.flush())) return;
        const refused = await attempt(() => api.POST('/api/v1/schools/{school}/prospectus/submissions/', { params: { path } }));
        await draft.reload().catch(sayWhy);
        toast(refused || 'Sent to Maple for review.');
      },
    };
  }, [draft, school]);
  return { doc: drawn.doc, live: { ...actions, state: drawn.state } };
}

function Editor({ school, first }: { school: SchoolRef; first: ProspectusEditorInput }) {
  const { wide } = useShell();
  const me = useAdminPerson(school.id);
  const { doc, live } = useEditor(school.id, first);
  const a = { me, prospectusEditor: doc };
  return wide ? <ProspectusEditorDesk a={a} live={live} /> : <ProspectusEditorPhone a={a} live={live} />;
}

function SchoolProspectus({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useAdminPerson(school.id);
  // Read once: the draft keeps itself current while the page is open.
  const page = useQuery({ queryKey: ['school', school.id, 'prospectus'], queryFn: () => load(school.id), gcTime: 0, staleTime: Infinity });
  if (page.data?.listed) return <Editor school={school} first={page.data} />;
  return (
    <ProspectusFrame me={me} phone={!wide}>
      {page.data ? (
        <EmptyState icon="school" title="Not on the School Network yet" body="Your prospectus is what learners read on the School Network. Ask Maple to list your school, then prepare it here." />
      ) : page.isError ? (
        <>
          <ErrorText message="Could not load your prospectus." />
          <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
        </>
      ) : (
        <Loading label="Loading your prospectus" />
      )}
    </ProspectusFrame>
  );
}

/** Real builds: the prospectus of the school the person runs admissions at. */
export function LiveProspectusEditor() {
  return (
    <AdmissionsSchool title={PROSPECTUS_TITLE} body="Your school’s leaders and registrar keep its public prospectus.">
      {(school) => <SchoolProspectus key={school.id} school={school} />}
    </AdmissionsSchool>
  );
}
