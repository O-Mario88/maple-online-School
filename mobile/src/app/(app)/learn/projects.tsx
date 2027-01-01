import { iconArt, Image } from '@/components/picture';
import { useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, type ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell, usePageTitle } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { HomeCanvas } from '@/features/learner/home/HomeFrame';
import { ProjectAssessment } from '@/features/learner/projects/ProjectAssessment';
import { ProjectDetail } from '@/features/learner/projects/ProjectDetail';
import { ProjectList, StatCards } from '@/features/learner/projects/ProjectList';
import { type Page, type ProjectsState, useProjects } from '@/features/learner/projects/useProjects';
import { setProjects, withFull } from '@/features/learner/projects/projects-live';
import { adaptProjectsPage, learnerAssetSource, useLearnerProjectBoard, useProposeLearnerProject } from '@/features/learner/records-api';
import { useLearnerProject, useLearnerProjects } from '@/features/learner/subjects/project-api';
import { mockData } from '@/lib/mock';
import { Maple, Space } from '@/constants/maple';
import { ScrollHost, useBringIntoView } from '@/components/shell/bring-into-view';
import { PageScroll } from '@/components/shell/PageScroll';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Overlay } from '@/constants/palette';

/** The Projects reference is a full 1536-wide page, sidebar included; the desktop layout uses its pixels. */
const PROJ_REF_WIDTH = 1536;
/** Where the reference's content starts and ends inside its margins; trimmed so it lines up with the top bar. */
const PROJ_TRIM = { left: 30, right: 17 } as const;
const INK = Maple.navy;
const NAVY = Maple.blueHover;
const BODY = Maple.body;
const BLUE = Maple.blue;

function SubjectMenu({ page, s }: { page: Page; s: ProjectsState }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.subjectWrap}>
      <Pressable style={styles.subject} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={styles.subjectText}>{s.subject ?? 'All Subjects'}</Text>
        <Icon name="chevronDown" size={13} color={INK} />
      </Pressable>
      {open ? (
        <View style={styles.menu}>
          {[undefined, ...page.subjects].map((x) => (
            <Pressable
              key={x ?? 'all'}
              style={styles.menuItem}
              onPress={() => {
                s.setSubject(x);
                setOpen(false);
              }}
              accessibilityRole="menuitem">
              <Text style={[styles.menuText, x === s.subject && styles.menuOn]}>{x ?? 'All Subjects'}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** A learner proposes their own project idea; it waits for the teacher's approval. */
function NewProject({ page, s, open, onClose, onPropose }: { page: Page; s?: ProjectsState; open: boolean; onClose: () => void; onPropose?: (title: string, subject: string) => void }) {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(page.subjects[0] ?? 'Integrated');
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.scrim, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Propose a new project</Text>
          <Text style={styles.sheetSub}>Your teacher approves it and links it to the right CBC competencies.</Text>
          <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="Project title, e.g. Clean Water for Our Village" placeholderTextColor={Maple.secondary} accessibilityLabel="Project title" />
          <View style={styles.chips}>
            {page.subjects.map((x) => (
              <Pressable key={x} style={[styles.chip, x === subject && styles.chipOn]} onPress={() => setSubject(x)} accessibilityRole="radio" accessibilityState={{ checked: x === subject }}>
                <Text style={[styles.chipText, x === subject && styles.white]}>{x}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.sheetBtns}>
            <Pressable style={[styles.btn, styles.btnGhost]} onPress={onClose} accessibilityRole="button">
              <Text style={[styles.btnText, { color: BLUE }]}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, !title.trim() && styles.off]}
              disabled={!title.trim()}
              onPress={() => {
                const clean = title.trim();
                s?.propose(clean, subject);
                onPropose?.(clean, subject);
                setTitle('');
                onClose();
              }}
              accessibilityRole="button">
              <Text style={styles.btnText}>Send to teacher</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Desktop({ page, s, onNew }: { page: Page; s: ProjectsState; onNew: () => void }) {
  const titleType = usePageTitle();
  return (
    <View style={styles.canvas}>
      <Image decorative source={page.pageIcon} style={styles.pageIcon} />
      <View style={styles.titleBlock}>
        <View style={styles.crumbs}>
          <Text style={styles.crumbLink}>Home</Text>
          <Icon name="chevronRight" size={11} color={BODY} />
          <Text style={styles.crumbOn}>Projects</Text>
        </View>
        <Text style={[styles.title, titleType]} {...PAGE_TITLE}>
          Projects
        </Text>
        <Text style={styles.sub}>Explore, create, and submit projects that build real-world skills and CBC competencies.</Text>
      </View>
      <View style={styles.subjectPos}>
        <SubjectMenu page={page} s={s} />
      </View>
      <Pressable style={styles.newBtn} onPress={onNew} accessibilityRole="button">
        <Icon name="plus" size={16} color={Maple.surface} />
        <Text style={styles.newText}>New Project</Text>
      </Pressable>
      <View style={styles.statsPos}>
        <StatCards page={page} s={s} />
      </View>
      <View style={styles.listPos}>
        <ProjectList s={s} />
      </View>
      <View style={[styles.card, styles.detailPos]}>
        <ProjectDetail page={page} p={s.open} s={s} />
      </View>
      {s.panel ? (
        <View style={[styles.card, styles.panelPos]}>
          <ProjectAssessment page={page} p={s.open} onClose={() => s.setPanel(false)} />
        </View>
      ) : (
        <Pressable style={styles.showPanel} onPress={() => s.setPanel(true)} accessibilityRole="button">
          <Text style={styles.showPanelText}>Show assessment (RACE)</Text>
        </Pressable>
      )}
    </View>
  );
}

function Phone({ page, s, onNew }: { page: Page; s: ProjectsState; onNew: () => void }) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <View style={styles.phoneRoot}>
      <PageScroll ref={scroll} contentContainerStyle={styles.phone}>
        <ScrollHost.Provider value={scroll}>
          <PhoneParts page={page} s={s} onNew={onNew} />
        </ScrollHost.Provider>
      </PageScroll>
    </View>
  );
}

/** The summary, then the list below it, or the project opened. What a press shows is brought into sight. */
function PhoneParts({ page, s, onNew }: { page: Page; s: ProjectsState; onNew: () => void }) {
  const titleType = usePageTitle();
  const [detail, setDetail] = useState(false);
  const [top, toTop] = useBringIntoView();
  const [list, toList] = useBringIntoView();
  const shown = useRef(detail);
  useEffect(() => {
    if (shown.current === detail) return;
    shown.current = detail;
    (detail ? toTop : toList)();
  });
  if (detail) {
    return (
      <>
        <View ref={top}>
          <Pressable style={styles.back} onPress={() => setDetail(false)} accessibilityRole="button">
            <Icon name="chevronLeft" size={14} color={BLUE} />
            <Text style={styles.crumbLink}>All projects</Text>
          </Pressable>
        </View>
        <View style={styles.cardP}>
          <ProjectDetail page={page} p={s.open} s={s} phone />
        </View>
        <View style={styles.cardP}>
          <ProjectAssessment page={page} p={s.open} />
        </View>
      </>
    );
  }
  return (
    <>
      <View style={styles.phoneHead}>
        <View style={styles.flex}>
          <Text style={[styles.titleP, titleType]} {...PAGE_TITLE}>
            Projects
          </Text>
          <Text style={styles.subP}>Real-world projects that build your CBC competencies.</Text>
        </View>
        <Pressable style={styles.newBtnP} onPress={onNew} accessibilityRole="button" accessibilityLabel="New project">
          <Icon name="plus" size={18} color={Maple.surface} />
        </Pressable>
      </View>
      <StatCards page={page} s={s} phone onPick={toList} />
      <SubjectMenu page={page} s={s} />
      <View ref={list}>
        <ProjectList s={s} onOpen={() => setDetail(true)} />
      </View>
    </>
  );
}

const SET_PICTURE = '/api/v1/site/assets/learner/assign-hero-blueprint.png';

/** The learner's board with the projects set in their subjects, which have no pictures of their own. */
function withSet(page: Page, items: Parameters<typeof setProjects>[0]): Page {
  const pictures = { thumb: iconArt('folder', 'blue') as unknown as number, hero: learnerAssetSource(SET_PICTURE) as unknown as number };
  const set = setProjects(items, page.projects.length).map((p) => ({ ...p, ...pictures }));
  return { ...page, projects: [...page.projects, ...set], subjects: [...new Set([...page.subjects, ...set.map((p) => p.subject)])] };
}

function LiveProjectsDesign() {
  const query = useLearnerProjectBoard();
  const set = useLearnerProjects();
  const propose = useProposeLearnerProject();
  const [newOpen, setNewOpen] = useState(false);
  const page = useMemo(() => (query.data && !set.isPending ? withSet(adaptProjectsPage(query.data), set.data ?? []) : null), [query.data, set.data, set.isPending]);

  if (query.isPending || set.isPending) return <View style={styles.stateWrap}><Loading label="Loading projects" /></View>;
  // Without either list the page would say nothing is set when something may be.
  const failed = query.error ?? set.error;
  if (failed || !page) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={failed?.message ?? 'Could not load projects.'} />
        <Button label="Try again" onPress={() => void Promise.all([query.refetch(), set.refetch()])} />
      </View>
    );
  }
  if (page.projects.length === 0) {
    return (
      <Screen title="Projects" subtitle="Explore, create, and submit projects that build real-world skills and CBC competencies.">
        <EmptyState
          icon="sparkle"
          title="No projects assigned yet"
          body="Your teacher's CBC competency projects appear here, or you can propose a project idea."
          action={<Button label="Propose a project" icon="plus" onPress={() => setNewOpen(true)} />}
        />
        <NewProject
          page={page}
          open={newOpen}
          onClose={() => setNewOpen(false)}
          onPropose={(title, subject) => propose.mutate({ title, subject })}
        />
      </Screen>
    );
  }
  return <ProjectsView page={page} onPropose={(title, subject) => propose.mutate({ title, subject })} />;
}

/** Inventory: the learner's NCDC projects: list, detail, RACE assessment and competency identifiers. */
export default function ProjectsScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveProjectsDesign />;
  return <ProjectsView page={mock.learner.projectsPage} />;
}

function ProjectsView({ page, onPropose }: { page: Page; onPropose?: (title: string, subject: string) => void }) {
  // The Assignments page opens one project by its address.
  const { project } = useLocalSearchParams<{ project?: string }>();
  const list = useProjects(page, project);
  const work = list.open.work;
  const full = useLearnerProject(work?.key ?? '', work?.project ?? 0, work !== undefined);
  const s: ProjectsState = work ? { ...list, open: withFull(list.open, full.data) } : list;
  const { wide } = useShell();
  const [newOpen, setNewOpen] = useState(false);
  return (
    <View style={styles.flex}>
      {wide ? (
        <PageScroll style={styles.deskBg}>
          <HomeCanvas refWidth={PROJ_REF_WIDTH} trim={PROJ_TRIM}>
            <Desktop page={page} s={s} onNew={() => setNewOpen(true)} />
          </HomeCanvas>
        </PageScroll>
      ) : (
        <Phone page={page} s={s} onNew={() => setNewOpen(true)} />
      )}
      <NewProject page={page} s={s} open={newOpen} onClose={() => setNewOpen(false)} onPropose={onPropose} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  white: { color: Maple.surface },
  deskBg: { backgroundColor: Maple.canvas },
  canvas: { width: PROJ_REF_WIDTH, height: 1024, backgroundColor: Maple.canvas },
  pageIcon: { position: 'absolute', left: 217, top: 62, width: 58, height: 58 },
  titleBlock: { position: 'absolute', left: 291, top: 60 },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  crumbLink: { fontSize: 11.5, color: BLUE },
  crumbOn: { fontSize: 11.5, fontWeight: '600', color: NAVY },
  title: { marginTop: 2, fontSize: 26, fontWeight: '800', color: NAVY, letterSpacing: -0.6 },
  sub: { marginTop: 2, fontSize: 13.5, color: BODY },
  subjectPos: { position: 'absolute', left: 1171, top: 73, width: 195, zIndex: 3 },
  subjectWrap: { zIndex: 3 },
  subject: { height: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  subjectText: { fontSize: 12.5, fontWeight: '600', color: NAVY },
  menu: { position: 'absolute', top: 38, left: 0, right: 0, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, zIndex: 4 },
  menuItem: { height: 30, justifyContent: 'center', paddingHorizontal: 12 },
  menuText: { fontSize: 12, color: INK },
  menuOn: { color: BLUE, fontWeight: '700' },
  newBtn: { position: 'absolute', left: 1378, top: 73, width: 136, height: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 6, backgroundColor: Maple.blue },
  newText: { fontSize: 12.5, fontWeight: '600', color: Maple.surface },
  statsPos: { position: 'absolute', left: 216, top: 139, width: 934 },
  listPos: { position: 'absolute', left: 216, top: 238, width: 381 },
  card: { position: 'absolute', padding: 8, borderRadius: 16, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  detailPos: { left: 608, top: 226, width: 542, height: 776 },
  panelPos: { left: 1160, top: 138, width: 370, height: 866, padding: 13 },
  showPanel: { position: 'absolute', left: 1160, top: 138, width: 370, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  showPanelText: { fontSize: 12.5, fontWeight: '600', color: BLUE },
  phoneRoot: { flex: 1, backgroundColor: Maple.canvas },
  phone: { gap: 12, padding: Space.md, paddingBottom: 110 },
  phoneHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleP: { fontSize: 22, fontWeight: '800', color: NAVY },
  subP: { marginTop: 2, fontSize: 12, color: BODY },
  newBtnP: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: Maple.blue },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardP: { padding: 12, borderRadius: 16, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: Overlay.tint080C14A55 },
  sheet: { width: '100%', maxWidth: 440, padding: 20, gap: 12, borderRadius: 14, backgroundColor: Maple.surface },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: INK },
  sheetSub: { marginTop: -6, fontSize: 12.5, color: BODY },
  input: { height: 42, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine, fontSize: 13.5, color: INK },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { height: 30, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 15, borderWidth: 1, borderColor: Maple.blueLine },
  chipOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  chipText: { fontSize: 12, color: INK },
  sheetBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
  btn: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: Maple.blue },
  btnGhost: { borderWidth: 1.5, borderColor: BLUE, backgroundColor: Maple.surface },
  btnText: { fontSize: 13.5, fontWeight: '600', color: Maple.surface },
  off: { opacity: 0.45 },
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: Maple.blueSoft },
});
