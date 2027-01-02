/** The Assignment Workspace, from Edwin's reference: the brief, the learner's work and what is left to do, side by side. */
import { router } from 'expo-router';
import { type ComponentRef, type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { type ScrollView, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { ScrollHost, useBringIntoView } from '@/components/shell/bring-into-view';
import { PageScroll } from '@/components/shell/PageScroll';
import { Maple, Space } from '@/constants/maple';
import { ReviewCard } from '@/features/learner/review/ReviewCard';
import { toast } from '@/lib/toast';
import type { DeviceCopy } from '@/lib/work/device-copy';

import { InstructionsCard, ResourcesCard } from './BriefCards';
import { EditorCard } from './EditorCard';
import { ChecklistCard, DetailsCard, FilesCard } from './SideCards';
import { ReturnedCard } from './ReturnedCard';
import { SubmitReview } from './SubmitReview';
import { ThinkFirst } from './ThinkFirst';
import { StartWork, TimeUp } from './Timed';
import type { UnsentDraft } from './useAutosave';
import { useWorkspace } from './useWorkspace';
import { card } from './work-style';
import { WorkButton } from './WorkButton';
import { WorkHead, WorkTitle } from './WorkHead';
import { type PageTab, waitsToStart, type WorkActions, type WorkPage, type WorkTab } from './workspace';

/** Three columns from this width; the brief beside the work, with the rest below, from WIDE to there; one column under it. */
const DESKTOP = 1180;
const WIDE = 820;
const PHONE = 640;

/** Where marked work is read. The tab stays here while there is nothing to read. */
function FeedbackWaiting({ handedIn }: { handedIn: boolean }) {
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Feedback
      </Text>
      <Text style={card.text}>{handedIn ? 'Your teacher has your work. Their marks and feedback appear here once they have marked it.' : 'Your teacher’s marks and feedback appear here after you submit and they mark your work.'}</Text>
    </View>
  );
}

/** How often a button below has opened a tab, or a part of the work, that starts above it. */
const NOT_ASKED = { start: 0, work: 0 };

/** Holds a part of the page, and brings its start into sight each time a button below it opens it. */
function InSight({ asked, children }: { asked: number; children: ReactNode }) {
  const [ref, bring] = useBringIntoView();
  const show = useEffectEvent(bring);
  useEffect(() => {
    if (asked > 0) show();
  }, [asked]);
  return (
    <View ref={ref} style={styles.held}>
      {children}
    </View>
  );
}

interface PageProps {
  readonly work: WorkPage;
  readonly actions: WorkActions;
  /** The device's own copy of words Maple does not have yet; none in a preview. */
  readonly copy?: DeviceCopy<UnsentDraft>;
}

/** Timed work shows only what it is and how long it takes until the learner starts it. */
export function WorkspacePage(props: PageProps) {
  const { width } = useWindowDimensions();
  const phone = width < PHONE;
  if (!waitsToStart(props.work)) return <Workbench {...props} />;
  return (
    <PageScroll style={styles.page} contentContainerStyle={[styles.content, phone && styles.contentPhone]}>
      <WorkTitle work={props.work} phone={phone} />
      <StartWork work={props.work} onStart={props.actions.start} />
    </PageScroll>
  );
}

function Workbench({ work: given, actions, copy }: PageProps) {
  const s = useWorkspace(given, actions, copy);
  const { work } = s;
  const { width } = useWindowDimensions();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [tab, setTab] = useState<PageTab>('work');
  const [workTab, setWorkTab] = useState<WorkTab>(work.viva.alone ? 'viva' : 'text');
  const [asked, setAsked] = useState(NOT_ASKED);
  const phone = width < PHONE;
  const wide = width >= WIDE;

  /** Another tab would take the recorder away with what is being said, so Stop comes first. */
  const speaking = () => {
    if (s.voice.speaking) toast('Press Stop first, so your recording is kept.');
    return s.voice.speaking;
  };
  const onEditor = (next: WorkTab) => {
    if (next === workTab || !speaking()) setWorkTab(next);
  };
  const onTab = (next: PageTab) => {
    if (next !== tab && speaking()) return;
    setAsked((was) => ({ ...was, work: 0 }));
    if (next === 'feedback' && work.status === 'graded') router.push({ pathname: '/learn/assignments/[id]/feedback', params: { id: work.ref } });
    else setTab(next);
  };
  // In one column what opens is above the button that opened it; beside it there is nothing to bring.
  const toStart = () => {
    if (!wide) setAsked((was) => ({ ...was, start: was.start + 1 }));
  };
  const onTabFromBelow = (next: PageTab) => {
    onTab(next);
    toStart();
  };
  const onWork = (next: WorkTab) => {
    if (next !== workTab && speaking()) return;
    setWorkTab(next);
    setTab('work');
    if (!wide) setAsked((was) => ({ ...was, work: was.work + 1 }));
  };
  const side = { s, onTab: onTabFromBelow, onWork };

  const brief = (
    <>
      <InstructionsCard work={work} />
      <ResourcesCard s={s} />
    </>
  );
  const centre =
    s.over ? <TimeUp written={work.files.length > 0} readAgain={s.readAgain} /> : tab === 'submit' ? <SubmitReview s={s} onWork={onWork} onSent={toStart} /> : tab === 'feedback' ? <FeedbackWaiting handedIn={work.status === 'submitted'} /> : (
      <>
        <ThinkFirst s={s} phone={phone} />
        <InSight asked={asked.work}>
          <EditorCard s={s} tab={workTab} onTab={onEditor} phone={phone} />
        </InSight>
      </>
    );
  const rest = (
    <>
      <ChecklistCard {...side} tab={tab} />
      <FilesCard {...side} />
      <DetailsCard s={s} />
    </>
  );

  return (
    <ScrollHost.Provider value={scroll}>
      <PageScroll ref={scroll} style={styles.page} contentContainerStyle={[styles.content, phone && styles.contentPhone]} keyboardShouldPersistTaps="handled">
        <WorkHead s={s} tab={tab} onTab={onTab} phone={phone} />
        {given.peer_review ? <ReviewCard id={work.ref} /> : null}
        {work.returned ? <ReturnedCard returned={work.returned} /> : null}
        {width >= DESKTOP ? (
          <View style={styles.columns}>
            <View style={styles.left}>{brief}</View>
            <View style={styles.centre}>{centre}</View>
            <View style={styles.right}>{rest}</View>
          </View>
        ) : wide ? (
          <View style={styles.columns}>
            <View style={styles.stack}>
              {tab === 'instructions' ? null : centre}
              {brief}
            </View>
            <View style={styles.rightWide}>{rest}</View>
          </View>
        ) : (
          <View style={styles.stack}>
            <InSight asked={asked.start}>{tab === 'instructions' ? brief : centre}</InSight>
            {tab === 'work' ? rest : null}
            {tab === 'instructions' ? <WorkButton label="Start my work" icon="squarePen" onPress={() => onTabFromBelow('work')} /> : null}
          </View>
        )}
      </PageScroll>
    </ScrollHost.Provider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Maple.canvas },
  content: { paddingHorizontal: Space.lg, paddingTop: Space.xs, paddingBottom: Space.xl, gap: Space.sm },
  contentPhone: { paddingHorizontal: Space.md },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  left: { flex: 575, minWidth: 0, gap: Space.sm },
  centre: { flex: 1075, minWidth: 0, gap: Space.sm },
  right: { flex: 600, minWidth: 0, gap: Space.sm },
  rightWide: { width: 300, gap: Space.sm },
  stack: { flex: 1, minWidth: 0, gap: Space.sm },
  held: { gap: Space.sm },
});
