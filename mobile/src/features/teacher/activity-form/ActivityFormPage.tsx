/**
 * The teacher's activity form, to Edwin's specification and mockup of 24 December 2026: six tabs and a review, with
 * what goes with the open tab beside it. One component draws the sample in the design build and the Go API's activity
 * in the real one.
 */
import { StyleSheet, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Maple, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton } from '@/features/learner/activity/parts';
import { Columns } from '@/features/teacher/squads/squads-parts';
import { useWindowDimensions } from '@/lib/window-size';

import { AssessmentTab } from './AssessmentTab';
import { DetailsTab } from './DetailsTab';
import { type FormSource, type FormTab, nextTab, tabName, tabsOf } from './form-page';
import { FormDrawers } from './FormDrawers';
import { FormHead } from './FormHead';
import { FormSide } from './FormSide';
import { GuidanceTab } from './GuidanceTab';
import { PartTwoTab } from './PartTwoTab';
import { PaperTab } from './PaperTab';
import { ReviewTab } from './ReviewTab';
import { ScenarioTab } from './ScenarioTab';
import { SettingsTab } from './SettingsTab';
import { type FormState, useActivityForm } from './useActivityForm';

/** Two columns from this width; under it what goes with the tab follows it. */
const TWO_COLUMNS = 1000;
const PHONE = 640;
/** The hero's drawing needs this much width to sit clear of the activity's name. */
const DRAWN = 1100;

/** Back to the tab before, and on to the next by name. */
function Steps({ s }: { s: FormState }) {
  const tabs = tabsOf(s.source);
  const [back, on] = [nextTab(s.tab, -1, tabs), nextTab(s.tab, 1, tabs)];
  return (
    <View style={ui.between}>
      {back ? <PageButton look="quiet" icon="arrowLeft" label="Back" says={`Back to ${tabName(back)}`} onPress={() => s.setTab(back)} /> : <View />}
      {on ? <PageButton forward label={on === 'review' ? 'Review & publish' : `Continue to ${tabName(on)}`} onPress={() => s.setTab(on)} /> : null}
    </View>
  );
}

function Main({ s, phone }: { s: FormState; phone: boolean }) {
  switch (s.tab) {
    case 'details':
      return s.source.paper ? <PaperTab s={s} part={s.source.paper} /> : <DetailsTab s={s} />;
    case 'scenario':
      return <ScenarioTab s={s} />;
    case 'guidance':
      return <GuidanceTab s={s} phone={phone} steps={<Steps s={s} />} />;
    case 'part2':
      return <PartTwoTab s={s} />;
    case 'assessment':
      return <AssessmentTab s={s} />;
    case 'settings':
      return <SettingsTab s={s} phone={phone} />;
    default:
      return <ReviewTab s={s} />;
  }
}

export function ActivityFormPage({ source, startTab }: { source: FormSource; startTab: FormTab }) {
  const { width } = useWindowDimensions();
  const s = useActivityForm(source, startTab);
  const phone = width < PHONE;
  const main = (
    <>
      <Main s={s} phone={phone} />
      {s.tab === 'guidance' ? null : <Steps s={s} />}
    </>
  );
  return (
    <PageScroll style={styles.page} contentContainerStyle={[styles.content, phone && styles.contentPhone]} keyboardShouldPersistTaps="handled">
      <FormHead s={s} phone={phone} drawn={width >= DRAWN} stacked={phone} />
      {width >= TWO_COLUMNS ? (
        <Columns side="right" left={main} right={<FormSide s={s} />} />
      ) : (
        <View style={styles.stack}>
          {main}
          <FormSide s={s} />
        </View>
      )}
      <FormDrawers s={s} />
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Maple.canvas },
  content: { width: '100%', maxWidth: 1480, alignSelf: 'center', paddingHorizontal: Space.xl, paddingTop: Space.lg, paddingBottom: Space.xxxl, gap: Space.md },
  contentPhone: { paddingHorizontal: Space.md },
  stack: { gap: Space.md },
});
