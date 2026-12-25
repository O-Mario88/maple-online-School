/**
 * School admin › Edit School Prospectus (Edwin's School Connect mockup 18, approved 19 Dec 2026): the school's public
 * profile as a draft, saved as it changes, previewed as learners will read it and sent to Maple, which alone puts it
 * on the profile. The real page passes its actions (LiveProspectusEditor).
 */
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { adaptProfile, type ProfileFile, type ProfileInput } from '@/features/learner/exams/profile/profile';
import { ProfileBody } from '@/features/learner/exams/profile/ProfileViews';
import { ExamFrame } from '@/features/school/exams/ExamFrame';
import type { Saved } from '@/features/school/exams/form';
import type { AdminMe } from '@/features/school/kit/AdminKit';
import type { MockData } from '@/mock';

import type { Edit, SaveState } from './draft';
import { ActivitiesCard, type CardActions, FacilitiesCard, ProjectsCard, ResourcesCard, ResultsCard, type Room, StatisticsCard, WordsCard } from './ProspectusCards';
import { adaptProspectus, examsOffered, type ProspectusEditorInput, type ProspectusPage, putAt, removeAt, type ResultToSend } from './prospectusEditor';
import { ActivitiesSheet, FacilitiesSheet, FacilitySheet, MenuSheet, PeopleSheet, ProjectSheet, ResourceSheet, ResultSheet, type Upload } from './ProspectusSheets';

export const PROSPECTUS_TITLE = 'Edit School Prospectus';
const SECTION = 'School Showcase';
/** From this window width the cards sit side by side as the mockup has them. */
const WIDE = 1280;
/** Below this the cards' contents stack; a tablet keeps the table and rows of three. */
const NARROW = 700;

export interface ProspectusLive {
  apiUrl: string;
  state: SaveState;
  edit: (change: Edit) => Saved;
  type: (change: Edit) => void;
  retry: () => void;
  upload: Upload;
  changeCover: () => Promise<void>;
  sendResults: (r: ResultToSend, media: string) => Saved;
  open: (url: string, name: string) => void;
  download: (url: string, name: string) => void;
  /** Opens School Profile, where the levels and the year are kept. */
  openProfile: () => void;
  preview: () => Promise<ProfileInput | null>;
  submit: () => Promise<void>;
}

interface FrameProps {
  me: AdminMe;
  phone?: boolean;
  school?: string;
  right?: ReactNode;
  children: ReactNode;
}

/** The page's frame with its heading, around the page or what is said while there is none. */
export function ProspectusFrame({ me, phone, school, right, children }: FrameProps) {
  return (
    <ExamFrame me={me} phone={phone} section={SECTION} here={PROSPECTUS_TITLE} active="School Profile" subtitle={[school, 'School Administration', SECTION].filter(Boolean).join(' · ')} right={right}>
      {children}
    </ExamFrame>
  );
}

function Preview({ me, phone, profile, apiUrl, onFile, onBack }: { me: AdminMe; phone?: boolean; profile: ProfileInput; apiUrl: string; onFile: (f: ProfileFile) => void; onBack: () => void }) {
  const page = useMemo(() => adaptProfile(profile, apiUrl), [profile, apiUrl]);
  return (
    <ExamFrame me={me} phone={phone} section={PROSPECTUS_TITLE} here="Public profile preview" active="School Profile" subtitle="How learners will see your school once Maple has approved what you prepared." right={<Button label="Back to editing" icon="arrowLeft" variant="secondary" block={phone} onPress={onBack} />}>
      <ProfileBody page={page} live={{ onFile }} phone={phone} />
    </ExamFrame>
  );
}

function Notice({ notice }: { notice: NonNullable<ProspectusPage['notice']> }) {
  const bad = notice.tone === 'bad';
  return (
    <View style={[s.notice, bad && s.noticeBad]} accessibilityLiveRegion="polite">
      <Icon name={bad ? 'alert' : 'clock'} size={24} color={bad ? Maple.errorText : Maple.blueText} />
      <View style={s.fill}>
        <Text style={s.strong}>{notice.title}</Text>
        <Text style={s.small}>{notice.line}</Text>
      </View>
    </View>
  );
}

type Open =
  | { form: 'people' | 'results' | 'activities' | 'facilities' }
  | { form: 'project' | 'resource' | 'projectMenu' | 'resourceMenu'; at: number | null }
  | { form: 'facility'; at: number | null; list: boolean };

const SAVED: Saved = Promise.resolve('');
const nothing = () => undefined;
const later = () => Promise.resolve();

/** The form that is open, over the page. */
function Forms({ doc, live, open, setOpen }: { doc: ProspectusEditorInput; live?: ProspectusLive; open: Open; setOpen: (o: Open | null) => void }) {
  const { content } = doc;
  const close = () => setOpen(null);
  const edit = (change: Edit): Saved => live?.edit(change) ?? SAVED;
  const upload: Upload = live?.upload ?? (() => Promise.resolve(null));
  const quietly = (change: Edit) => () => {
    close();
    return edit(change);
  };
  switch (open.form) {
    case 'people':
      return <PeopleSheet content={content} onSave={(v) => edit((c) => ({ ...c, ...v }))} onClose={close} />;
    case 'activities':
      return <ActivitiesSheet content={content} onSave={(v) => edit((c) => ({ ...c, ...v }))} onClose={close} />;
    case 'results':
      return <ResultSheet exams={examsOffered(doc)} upload={upload} onSave={(v) => live?.sendResults(v.results, v.media) ?? SAVED} onClose={close} />;
    case 'facilities':
      return <FacilitiesSheet facilities={content.facilities} onOpen={(at) => setOpen({ form: 'facility', at, list: true })} onClose={close} />;
    case 'facility': {
      const { at, list } = open;
      const back = list ? () => setOpen({ form: 'facilities' }) : close;
      const remove = at === null ? undefined : () => edit((c) => ({ ...c, facilities: removeAt(c.facilities, at) }));
      return <FacilitySheet facility={at === null ? null : content.facilities[at]} upload={upload} onSave={(v) => edit((c) => ({ ...c, facilities: putAt(c.facilities, at, v) }))} onRemove={remove} onClose={back} />;
    }
    case 'project':
      return <ProjectSheet project={open.at === null ? null : content.projects[open.at]} upload={upload} onSave={(v) => edit((c) => ({ ...c, projects: putAt(c.projects, open.at, v) }))} onClose={close} />;
    case 'resource':
      return <ResourceSheet resource={open.at === null ? null : content.resources[open.at]} upload={upload} onSave={(v) => edit((c) => ({ ...c, resources: putAt(c.resources, open.at, v) }))} onClose={close} />;
    case 'projectMenu': {
      const at = open.at ?? 0;
      const p = content.projects[at];
      const flip = (published: boolean) => quietly((c) => ({ ...c, projects: putAt(c.projects, at, { ...c.projects[at], published }) }));
      return (
        <MenuSheet
          title={p.title}
          onClose={close}
          items={[
            { label: 'Edit', onPress: () => setOpen({ form: 'project', at }) },
            { label: p.published ? 'Hide from your profile' : 'Publish on your profile', onPress: flip(!p.published) },
            { label: 'Remove', onPress: quietly((c) => ({ ...c, projects: removeAt(c.projects, at) })) },
          ]}
        />
      );
    }
    case 'resourceMenu': {
      const at = open.at ?? 0;
      return (
        <MenuSheet
          title={content.resources[at].title}
          onClose={close}
          items={[
            { label: 'Rename or replace the file', onPress: () => setOpen({ form: 'resource', at }) },
            { label: 'Remove', onPress: quietly((c) => ({ ...c, resources: removeAt(c.resources, at) })) },
          ]}
        />
      );
    }
  }
}

interface PageProps {
  a: { me: AdminMe; prospectusEditor: ProspectusEditorInput };
  live?: ProspectusLive;
}

function Cards({ doc, page, live, room, setOpen }: { doc: ProspectusEditorInput; page: ProspectusPage; live?: ProspectusLive; room: Room; setOpen: (o: Open) => void }) {
  const on: CardActions = {
    type: live?.type ?? nothing,
    retry: live?.retry ?? nothing,
    changeCover: live?.changeCover ?? later,
    removeCover: () => void live?.edit((c) => ({ ...c, cover: '', cover_url: null })),
    openStat: (key) => (key === 'students' || key === 'staff' ? setOpen({ form: 'people' }) : live?.openProfile()),
    addResults: () => setOpen({ form: 'results' }),
    openFile: live?.open ?? nothing,
    downloadFile: live?.download ?? nothing,
    addProject: () => setOpen({ form: 'project', at: null }),
    projectMenu: (at) => setOpen({ form: 'projectMenu', at }),
    addResource: () => setOpen({ form: 'resource', at: null }),
    resourceMenu: (at) => setOpen({ form: 'resourceMenu', at }),
    editFacilities: () => setOpen({ form: 'facilities' }),
    editFacility: (at) => setOpen({ form: 'facility', at, list: false }),
    editActivities: () => setOpen({ form: 'activities' }),
  };
  const card = { page, on, room };
  const words = <WordsCard {...card} content={doc.content} state={live?.state ?? 'saved'} />;
  if (room !== 'wide')
    return (
      <>
        {words}
        <StatisticsCard {...card} />
        <ResultsCard {...card} />
        <ProjectsCard {...card} />
        <FacilitiesCard {...card} />
        <ResourcesCard {...card} />
        <ActivitiesCard {...card} />
      </>
    );
  return (
    <>
      <View style={s.columns}>
        <View style={s.words}>{words}</View>
        <View style={s.stats}>
          <StatisticsCard {...card} />
        </View>
      </View>
      <View style={s.columns}>
        <View style={s.results}>
          <ResultsCard {...card} />
        </View>
        <View style={s.projects}>
          <ProjectsCard {...card} />
        </View>
      </View>
      <View style={s.columns}>
        <View style={s.resources}>
          <ResourcesCard {...card} />
        </View>
        <View style={s.facilities}>
          <FacilitiesCard {...card} />
        </View>
        <View style={s.activities}>
          <ActivitiesCard {...card} />
        </View>
      </View>
    </>
  );
}

function Body({ a, live, phone }: PageProps & { phone?: boolean }) {
  const doc = a.prospectusEditor;
  const page = useMemo(() => adaptProspectus(doc, live?.apiUrl), [doc, live?.apiUrl]);
  const { width } = useWindowDimensions();
  const room: Room = width < NARROW ? 'phone' : !phone && width >= WIDE ? 'wide' : 'narrow';
  const [open, setOpen] = useState<Open | null>(null);
  const [preview, setPreview] = useState<ProfileInput | null>(null);
  if (preview) return <Preview me={a.me} phone={phone} profile={preview} apiUrl={live?.apiUrl ?? ''} onFile={(f) => live?.open(f.url, f.name)} onBack={() => setPreview(null)} />;
  const showPreview = async () => setPreview(live ? await live.preview() : (doc.preview ?? null));
  const buttons = (
    <>
      <Button label="Preview Public Profile" icon="eye" variant="secondary" size="large" block={phone} onPress={showPreview} />
      <Button label="Submit for Review" icon="send" size="large" block={phone} onPress={live?.submit ?? later} />
    </>
  );
  return (
    <ProspectusFrame me={a.me} phone={phone} school={page.name} right={buttons}>
      {page.notice ? <Notice notice={page.notice} /> : null}
      <Cards doc={doc} page={page} live={live} room={room} setOpen={setOpen} />
      {open ? <Forms doc={doc} live={live} open={open} setOpen={setOpen} /> : null}
    </ProspectusFrame>
  );
}

type Admin = Pick<MockData['schoolAdmin'], 'prospectusEditor'> & { me: AdminMe };

export function ProspectusEditorDesk({ a, live }: { a: Admin; live?: ProspectusLive }) {
  return <Body a={a} live={live} />;
}

export function ProspectusEditorPhone({ a, live }: { a: Admin; live?: ProspectusLive }) {
  return <Body a={a} live={live} phone />;
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  columns: { flexDirection: 'row', alignItems: 'stretch', gap: Space.md },
  words: { flex: 61, minWidth: 0 },
  stats: { flex: 39, minWidth: 0 },
  results: { flex: 52, minWidth: 0 },
  projects: { flex: 48, minWidth: 0 },
  resources: { flex: 30, minWidth: 0 },
  facilities: { flex: 37, minWidth: 0 },
  activities: { flex: 33, minWidth: 0 },
  strong: { ...TypeScale.button, color: Maple.navy },
  small: { ...TypeScale.bodySecondary, color: Maple.body },
  notice: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  noticeBad: { backgroundColor: Maple.errorSoft },
});
