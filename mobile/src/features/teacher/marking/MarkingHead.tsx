/** The top of the marking workspace: where it sits, the navy hero naming the work, and how far the class's marking has come. */
import Head from 'expo-router/head';
import { StyleSheet, Text, View } from 'react-native';

import { Image } from '@/components/picture';
import { usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';
import { Crumbs } from '@/features/learner/work/Crumbs';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { countsOf, type MarkingView } from './marking-page';

/** The drawing keeps its own shape (816 by 217 in the design) at the hero's height. */
const ART_SHAPE = 816 / 217;

function Hero({ view, phone, drawn }: { view: MarkingView; phone: boolean; drawn: boolean }) {
  const title = usePageTitle();
  const facts = [view.classLabel, view.subject, view.kind, `${view.marks} marks`].filter(Boolean);
  return (
    <View style={styles.hero}>
      {view.art && drawn ? <Image source={view.art} decorative style={styles.art} contentFit="cover" contentPosition="right" /> : null}
      <View style={[styles.heroText, !drawn && styles.heroTextAlone, phone && styles.heroTextPhone]}>
        <Text style={[styles.title, title]} {...PAGE_TITLE}>
          {view.title}
        </Text>
        <Text style={styles.facts}>{facts.join('   •   ')}</Text>
      </View>
    </View>
  );
}

interface ProgressProps {
  readonly view: MarkingView;
  readonly stacked: boolean;
  readonly onGuide: () => void;
  readonly onExport: (() => void | Promise<void>) | null;
  /** Opens how the class did; null in the sample and while nothing is handed in. */
  readonly onResults: (() => void) | null;
}

/** "32 of 46 marked", the bar, what is waiting and what is missing, with the marking guide and the export. */
function Progress({ view, stacked, onGuide, onExport, onResults }: ProgressProps) {
  const c = countsOf(view.queue);
  return (
    <View style={[ui.card, styles.progress, stacked && styles.progressStacked]}>
      <View style={[styles.marked, stacked && styles.markedStacked]}>
        <Text style={styles.count}>{`${c.marked} of ${c.submitted} marked`}</Text>
        <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`${c.percent} percent of submissions marked`} accessibilityValue={{ min: 0, max: 100, now: c.percent }}>
          <View style={[styles.fill, { width: `${c.percent}%` }]} />
        </View>
        <Text style={styles.percent}>{`${c.percent}%`}</Text>
      </View>
      <View style={[styles.rest, stacked && styles.restStacked]}>
        {stacked ? null : <View style={styles.rule} />}
        <Text style={styles.figure}>
          <Text style={styles.figureBold}>{c.awaiting}</Text> awaiting marking
        </Text>
        <View style={styles.rule} />
        <Text style={styles.figure}>
          <Text style={styles.figureBold}>{c.missing}</Text> missing
        </Text>
        {stacked ? null : <View style={styles.rule} />}
      </View>
      <View style={[ui.wrap, styles.buttons]}>
        {onResults ? <PageButton look="quiet" icon="chart" label="Class results" onPress={onResults} /> : null}
        <PageButton look="quiet" icon="book" label="Marking guide" onPress={onGuide} />
        {onExport ? <PageButton look="quiet" icon="download" label="Export results" onPress={onExport} /> : null}
      </View>
    </View>
  );
}

interface MarkingHeadProps extends ProgressProps {
  readonly phone: boolean;
  /** Whether there is room for the hero's drawing beside its words. */
  readonly drawn: boolean;
}

export function MarkingHead({ view, phone, drawn, stacked, onGuide, onExport, onResults }: MarkingHeadProps) {
  return (
    <View style={styles.head}>
      <Head>
        <title>{`Marking: ${view.title} · Maple`}</title>
      </Head>
      <Crumbs items={[{ label: 'Assignments', href: '/teach/assignments' }, { label: 'Marking', href: '/teach/grading' }, { label: view.title, here: true }]} />
      <Hero view={view} phone={phone} drawn={drawn} />
      <Progress view={view} stacked={stacked} onGuide={onGuide} onExport={onExport} onResults={onResults} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: Space.sm },
  hero: { borderRadius: Radii.card, backgroundColor: Maple.navy, overflow: 'hidden', justifyContent: 'center' },
  art: { position: 'absolute', right: 0, top: 0, bottom: 0, aspectRatio: ART_SHAPE },
  heroText: { gap: Space.sm, paddingHorizontal: Space.xxl, paddingVertical: Space.xl, maxWidth: '62%' },
  heroTextAlone: { maxWidth: '100%' },
  heroTextPhone: { paddingHorizontal: Space.md, paddingVertical: Space.lg },
  title: { color: Maple.white },
  facts: { ...TypeScale.body, fontWeight: '500', color: Maple.white },
  progress: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: Space.lg, rowGap: Space.sm, paddingVertical: Space.sm },
  progressStacked: { alignItems: 'stretch', flexDirection: 'column', flexWrap: 'nowrap', paddingVertical: Space.md },
  marked: { flex: 1, minWidth: 320, flexDirection: 'row', alignItems: 'center', gap: Space.md },
  markedStacked: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', minWidth: 0 },
  count: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  track: { flex: 1, minWidth: 80, height: 10, borderRadius: Radii.pill, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radii.pill, backgroundColor: Maple.success },
  percent: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.successText },
  rest: { flexDirection: 'row', alignItems: 'center', gap: Space.lg },
  restStacked: { gap: Space.md },
  rule: { width: 1, height: 24, backgroundColor: Maple.borderStrong },
  figure: { ...TypeScale.body, color: Maple.navy },
  figureBold: { fontWeight: '700' },
  buttons: { gap: Space.sm },
});
