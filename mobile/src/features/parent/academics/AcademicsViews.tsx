import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ScrollHost } from '@/components/shell/bring-into-view';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { ViewedSkillTree } from '@/features/learner/progress/ViewedProgressScreen';
import { ChildCards, DeskHost, ParentDesk, ParentTopBar } from '@/features/portal/PortalFrame';
import { Card, CardHead, UnderTabs } from '@/features/portal/PortalParts';
import type { ParentAcademicsPortalData } from '@/features/portal/portalTypes';
import { BLUE, BODY, CANVAS, NAVY, PAGE_TITLE_TYPE, PAGE_TITLE_TYPE_PHONE, PHONE_INSET } from '@/features/portal/tokens';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { ACADEMICS_TABS, type AcademicsTab, academicsStartTab, type ParentAcademicsLive } from './academics-data';
import {
  FeedbackCard,
  GradesList,
  GradesTable,
  HomeworkList,
  HomeworkTable,
  ReportCardsCard,
  SubjectGrid,
  TeacherNotesCard,
  TermPicker,
} from './AcademicsCards';

const TABS = ACADEMICS_TABS;

/** How many rows of a list the Overview shows; its own tab shows them all. */
const OVERVIEW_ROWS = 4;
type Tab = AcademicsTab;

/** The tablet reference (no sidebar) is drawn at this width and scaled to the window. */
const TABLET_WIDTH = 1480;

/** The open tab, starting on the one the address names (?tab=, from the parent home sidebar). */
function useTab(): [Tab, (t: string) => void] {
  const { tab: slug } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(() => academicsStartTab(slug));
  return [tab, (t: string) => setTab(t as Tab)];
}

/** What the cards open on a real page: the work in a sheet, the Skill Tree in its tab. A design build has its own. */
function openers(a: ParentAcademicsPortalData['academics'], live: ParentAcademicsLive | undefined, setTab: (t: string) => void) {
  if (!live) return {};
  const latest = a.grades.find((g) => g.id === a.feedback.gradeId);
  return {
    homework: live.onOpenHomework,
    grade: live.onOpenGrade,
    subject: () => setTab('Skill Tree'),
    feedback: latest ? () => live.onOpenGrade(latest) : undefined,
    grades: () => setTab('Grades'),
  };
}

/** The page heading: title with its line beside it, and the term picker on the right. */
function Heading({ p, wide, live }: { p: ParentAcademicsPortalData; wide: boolean; live?: ParentAcademicsLive }) {
  return (
    <View style={styles.headRow}>
      <View style={[styles.headText, wide && styles.headTextWide]}>
        <Text style={styles.title} {...PAGE_TITLE}>
          Academics
        </Text>
        <Text style={styles.subtitle}>{wide ? 'Track assignments, view grades, and download report cards.' : 'Track assignments, view grades, access feedback, and download report cards.'}</Text>
      </View>
      <TermPicker term={p.term} terms={live?.availableTerms} onSelect={live?.onSelectTerm} />
    </View>
  );
}

/** Child Assignments, Grades & Digital Report Cards on the desktop reference (with the Parent sidebar). */
export function AcademicsDesk({ p, live }: { p: ParentAcademicsPortalData; live?: ParentAcademicsLive }) {
  const [tab, setTab] = useTab();
  const a = p.academics;
  const open = openers(a, live, setTab);
  return (
    <ParentDesk list={p.children} me={p.me} search="Search assignments, grades, or resources..." active="Academics">
      <Heading p={p} wide={false} live={live} />
      <UnderTabs items={TABS} active={tab} onChange={setTab} size={16} style={styles.tabs} />
      {tab === 'Overview' ? (
        <>
          {live?.help}
          <View style={styles.row}>
            <Card style={[styles.col, styles.colSubjects, styles.gap]}>
              <CardHead title="Subject Performance" link={live ? 'Skill Tree' : undefined} onLink={() => setTab('Skill Tree')} />
              <SubjectGrid subjects={a.subjects} size="small" onOpen={open.subject} />
            </Card>
            <Card style={[styles.col, styles.colAssign, styles.gap]}>
              <CardHead title="Upcoming Assignments" link="View All" onLink={() => setTab('Assignments')} />
              <HomeworkTable items={a.homework.slice(0, OVERVIEW_ROWS)} onOpen={open.homework} />
            </Card>
            <View style={[styles.col, styles.colNotes]}>
              <TeacherNotesCard notes={a.teacherNotes} layout="phone" />
            </View>
          </View>
          <View style={styles.row}>
            <Card style={[styles.col, styles.colGrades, styles.gap]}>
              <CardHead title="Recent Grades" link="View All" onLink={() => setTab('Grades')} />
              <GradesTable rows={a.grades.slice(0, OVERVIEW_ROWS)} onOpen={open.grade} feedback />
            </Card>
            <View style={[styles.col, styles.colFeedback]}>
              <FeedbackCard f={a.feedback} title="Annotated Feedback" layout="stack" primary onOpen={open.feedback} onAll={open.grades} />
            </View>
            <View style={[styles.col, styles.colReports]}>
              <ReportCardsCard a={a} title="Report Cards" compact={false} phone live={live} onViewAll={() => setTab('Report Cards')} />
            </View>
          </View>
        </>
      ) : (
        <FocusedTab tab={tab} setTab={setTab} p={p} live={live} />
      )}
    </ParentDesk>
  );
}

/** The child's Skill Tree, read-only: the selected child's in a real build, the sample learner's in a design build. */
function SkillTreeTab({ p, live }: { p: ParentAcademicsPortalData; live?: ParentAcademicsLive }) {
  const child = live ? live.skillTree : { learnerId: 0, name: p.children[0]?.name ?? 'Your child' };
  if (!child) {
    return (
      <Card style={styles.focusNarrow}>
        <Text style={styles.subtitle}>This child’s Skill Tree appears once their learner account is linked to yours.</Text>
      </Card>
    );
  }
  return <ViewedSkillTree learnerId={child.learnerId} name={child.name.trim().split(/\s+/)[0] ?? child.name} />;
}

/** One tab on its own (Assignments, Grades, Report Cards or Skill Tree), full width. */
function FocusedTab({ tab, setTab, p, live }: { tab: Tab; setTab: (t: string) => void; p: ParentAcademicsPortalData; live?: ParentAcademicsLive }) {
  const a = p.academics;
  const open = openers(a, live, setTab);
  if (tab === 'Skill Tree') return <SkillTreeTab p={p} live={live} />;
  if (tab === 'Assignments') {
    return (
      <Card style={[styles.gap, styles.focus]}>
        <CardHead title="Upcoming Assignments" subtitle="Homework and tasks set for this term, soonest first." />
        <HomeworkTable items={a.homework} onOpen={open.homework} />
      </Card>
    );
  }
  if (tab === 'Grades') {
    return (
      <View style={styles.row}>
        <Card style={[styles.col, styles.colGrades, styles.gap]}>
          <CardHead title="Recent Grades" subtitle="Released marks, newest first." />
          <GradesTable rows={a.grades} onOpen={open.grade} feedback />
        </Card>
        <View style={[styles.col, styles.colFeedback]}>
          <FeedbackCard f={a.feedback} title="Annotated Feedback" layout="stack" onOpen={open.feedback} onAll={null} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.focusNarrow}>
      <ReportCardsCard a={a} title="Term Report Cards" compact={false} live={live} />
    </View>
  );
}

/** The tablet reference: the same page without the sidebar, in three columns. */
export function AcademicsTablet({ p, live }: { p: ParentAcademicsPortalData; live?: ParentAcademicsLive }) {
  const [tab, setTab] = useTab();
  const a = p.academics;
  const open = openers(a, live, setTab);
  return (
    <DeskHost minWidth={TABLET_WIDTH}>
      <ParentTopBar list={p.children} me={p.me} />
      <View style={styles.tabletMain}>
        <Heading p={p} wide live={live} />
        <UnderTabs items={TABS} active={tab} onChange={setTab} size={18} style={styles.tabs} />
        {tab === 'Overview' ? live?.help : null}
        {tab === 'Overview' ? (
          <View style={styles.row}>
            <View style={[styles.col, styles.tCol1]}>
              <Card style={styles.gap}>
                <CardHead title="Academic Overview" size={20} link={live ? 'Skill Tree' : undefined} onLink={() => setTab('Skill Tree')} />
                <SubjectGrid subjects={a.subjects} onOpen={open.subject} />
              </Card>
              <Card style={styles.gap}>
                <CardHead title="Recent Grades" size={20} link="View All" onLink={() => setTab('Grades')} />
                <GradesTable rows={a.grades.slice(0, OVERVIEW_ROWS)} onOpen={open.grade} />
              </Card>
            </View>
            <View style={[styles.col, styles.tCol2]}>
              <Card style={styles.gap}>
                <CardHead title="Upcoming Assignments" size={20} link="View All" onLink={() => setTab('Assignments')} />
                <HomeworkList items={a.homework.slice(0, OVERVIEW_ROWS)} onOpen={open.homework} />
              </Card>
              <FeedbackCard f={a.feedback} title="Latest Feedback" layout="stack" onOpen={open.feedback} onAll={open.grades} />
            </View>
            <View style={[styles.col, styles.tCol3]}>
              <TeacherNotesCard notes={a.teacherNotes} layout="stack" />
              <ReportCardsCard a={a} title="Term Report Cards" compact={false} live={live} />
            </View>
          </View>
        ) : (
          <FocusedTab tab={tab} setTab={setTab} p={p} live={live} />
        )}
      </View>
    </DeskHost>
  );
}

function SectionHead({ title, onAll }: { title: string; onAll?: () => void }) {
  return (
    <View style={styles.phoneHead}>
      <Text style={styles.phoneSection} accessibilityRole="header">
        {title}
      </Text>
      {onAll ? (
        <Pressable onPress={onAll} accessibilityRole="link" accessibilityLabel={`View all ${title}`} hitSlop={8}>
          <Text style={styles.viewAll}>View All</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The phone reference: child cards, tabs, upcoming homework and recent grades, then feedback and report cards. */
export function AcademicsPhone({ p, live }: { p: ParentAcademicsPortalData; live?: ParentAcademicsLive }) {
  const [tab, setTab] = useTab();
  const a = p.academics;
  const open = openers(a, live, setTab);
  const show = (t: Tab) => tab === 'Overview' || tab === t;
  const [strip, placed] = useOpenTabInView(tab);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <View style={styles.phoneRoot}>
      <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.phoneScroll}>
        <Text style={styles.phoneTitle} {...PAGE_TITLE}>
          Academics
        </Text>
        <ChildCards list={p.children} />
        {/* Five tabs are wider than a small phone: the row scrolls sideways rather than widening the page. */}
        <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={styles.phoneTabsScroll} contentContainerStyle={styles.phoneTabsRow}>
          <UnderTabs items={TABS} active={tab} onChange={setTab} size={14.5} spread placed={placed} style={styles.phoneTabs} />
        </ScrollView>
        <View style={styles.phoneBody}>
          {tab === 'Overview' ? <ScrollHost.Provider value={scroll}>{live?.help}</ScrollHost.Provider> : null}
          {show('Assignments') ? (
            <View style={styles.phoneSectionWrap}>
              <SectionHead title="Upcoming Homework" onAll={tab === 'Overview' ? () => setTab('Assignments') : undefined} />
              <HomeworkList items={tab === 'Overview' ? a.homework.slice(0, OVERVIEW_ROWS) : a.homework} onOpen={open.homework} size="phone" />
            </View>
          ) : null}
          {show('Grades') ? (
            <View style={styles.phoneSectionWrap}>
              <SectionHead title="Recent Grades" onAll={tab === 'Overview' ? () => setTab('Grades') : undefined} />
              <GradesList rows={tab === 'Overview' ? a.grades.slice(0, OVERVIEW_ROWS) : a.grades} onOpen={open.grade} />
            </View>
          ) : null}
          {tab === 'Overview' ? <TeacherNotesCard notes={a.teacherNotes} layout="phone" /> : null}
          {show('Grades') ? <FeedbackCard f={a.feedback} title="Latest Feedback" layout="phone" onOpen={open.feedback} onAll={tab === 'Grades' ? null : open.grades} /> : null}
          {show('Report Cards') ? <ReportCardsCard a={a} title="Term Report Cards" compact={false} phone live={live} /> : null}
          {tab === 'Skill Tree' ? <SkillTreeTab p={p} live={live} /> : null}
          {tab === 'Overview' && live ? (
            <Pressable onPress={() => setTab('Skill Tree')} accessibilityRole="link">
              <Text style={styles.footLink}>See the Skill Tree and progress</Text>
            </Pressable>
          ) : null}
          {tab === 'Overview' ? (
            <Pressable onPress={() => router.push('/messages')} accessibilityRole="link" accessibilityLabel="Message a teacher">
              <Text style={styles.footLink}>Questions about a grade? Message the teacher</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  headText: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 18, flexWrap: 'wrap' },
  headTextWide: { gap: 32 },
  title: PAGE_TITLE_TYPE,
  subtitle: { fontSize: 16, color: BODY },
  tabs: { marginTop: 6, marginBottom: 22 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 20, marginBottom: 20 },
  col: { minWidth: 0, gap: 20 },
  gap: { gap: 16 },
  colSubjects: { flex: 1.25 },
  colAssign: { flex: 1.55 },
  colNotes: { flex: 1.15 },
  colGrades: { flex: 1.85 },
  colFeedback: { flex: 1.4 },
  colReports: { flex: 1.05 },
  focus: { maxWidth: 1000 },
  focusNarrow: { maxWidth: 640 },
  tabletMain: { paddingHorizontal: 36, paddingTop: 30, paddingBottom: 40 },
  tCol1: { flex: 1.5 },
  tCol2: { flex: 1 },
  tCol3: { flex: 1.05 },
  phoneRoot: { flex: 1, backgroundColor: CANVAS },
  phoneScroll: { paddingBottom: 40 },
  phoneTitle: { ...PAGE_TITLE_TYPE_PHONE, marginTop: 6, marginBottom: 12, paddingHorizontal: PHONE_INSET },
  phoneTabsScroll: { marginTop: 14, flexGrow: 0 },
  phoneTabsRow: { flexGrow: 1, paddingHorizontal: PHONE_INSET },
  phoneTabs: { flexGrow: 1, gap: 16 },
  phoneBody: { gap: 22, paddingHorizontal: PHONE_INSET, paddingTop: 22 },
  phoneSectionWrap: { gap: 14 },
  phoneHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  phoneSection: { fontSize: 21, fontWeight: '800', color: NAVY, letterSpacing: -0.3 },
  viewAll: { fontSize: 15.5, fontWeight: '500', color: BLUE },
  footLink: { textAlign: 'center', fontSize: 15, fontWeight: '600', color: BLUE },
});
