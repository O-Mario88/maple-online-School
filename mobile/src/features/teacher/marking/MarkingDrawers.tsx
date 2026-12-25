/** The drawers the workspace opens over the page, one at a time. Each is made anew when it opens, so it starts clean. */
import { Text } from 'react-native';

import { ui } from '@/features/learner/activity/page-style';

import { CorrectDrawer } from './CorrectDrawer';
import { CancelDrawer, RescheduleDrawer } from './FollowUpDrawers';
import { IndependenceDrawer } from './IndependenceDrawer';
import { DataTable, Drawer } from './marking-parts';
import { ScheduleDrawer } from './ScheduleDrawer';
import type { MarkingPageState } from './useMarkingPage';

function Guide({ s }: { s: MarkingPageState }) {
  return (
    <Drawer visible title="Marking guide" subtitle={s.view.title} onClose={() => s.setDrawer(null)}>
      <DataTable says="What each criterion looks for and the marks it carries" columns={['Criterion', 'Marks', 'What to look for']} rows={s.view.guide.map((g) => [g.name, String(g.marks), g.look])} flex={[7, 3, 10]} tight />
      <Text style={ui.quiet}>The marking guide is for teachers. Learners see what each criterion looks for, never the expected answers.</Text>
    </Drawer>
  );
}

export function MarkingDrawers({ s }: { s: MarkingPageState }) {
  const { drawer } = s;
  const work = s.view.open;
  if (!drawer) return null;
  if (drawer.kind === 'guide') return <Guide s={s} />;
  if (!work) return null;
  if (drawer.kind === 'correct') return work.assessment?.released ? <CorrectDrawer s={s} work={work} assessment={work.assessment} /> : null;
  if (drawer.kind === 'schedule') return work.plan ? <ScheduleDrawer s={s} work={work} plan={work.plan} pick={drawer.resources} /> : null;
  if (drawer.kind === 'independence') return work.independence ? <IndependenceDrawer seen={work.independence} learner={work.row.name} onClose={() => s.setDrawer(null)} /> : null;
  if (drawer.kind !== 'cancel' && drawer.kind !== 'reschedule') return null;
  const followUp = work.followUps.find((f) => f.id === drawer.followUp);
  if (!followUp) return null;
  return drawer.kind === 'cancel' ? <CancelDrawer s={s} followUp={followUp} learner={work.row.name} /> : <RescheduleDrawer s={s} followUp={followUp} learner={work.row.name} />;
}
