/** The independence report: each measure on its own, the eight dimensions, and the evidence they rest on. */
import { Text } from 'react-native';

import { ui } from '@/features/learner/activity/page-style';

import { countOf, type IndependenceView } from './marking-page';
import { DataTable, Drawer, Part, Pill } from './marking-parts';

export function IndependenceDrawer({ seen, learner, onClose }: { seen: IndependenceView; learner: string; onClose: () => void }) {
  return (
    <Drawer visible title="Independence report" subtitle={learner} onClose={onClose}>
      <Part title="Learning independence">
        {seen.level ? <Pill label={`${seen.level} independence`} tone="warning" /> : null}
        {seen.outcome ? <Text style={ui.text}>{`For the outcome: ${seen.outcome}`}</Text> : null}
        <DataTable
          says="Each measure of independence and the evidence so far"
          columns={['Measure', 'Current evidence']}
          flex={[3, 2]}
          rows={[...seen.measures.map((m) => [m.short, countOf(m, seen.none)]), ['Retention', seen.retention === 'Pending' ? 'Awaiting assessment' : seen.retention], ['Latest support', seen.latestSupport]]}
        />
        <Text style={ui.quiet}>Each measure is shown on its own. They are not added into one independence score.</Text>
      </Part>
      <Part title="Dimensions">
        <DataTable says="The eight dimensions of independence, what each asks and the evidence" columns={['Dimension', 'What Maple evaluates', 'Evidence']} flex={[2, 3, 2]} rows={seen.dimensions.map((d) => [d.name, d.asks, d.evidence])} />
      </Part>
      <Part title="Evidence history">
        <DataTable says="Each activity, the support given and the result" columns={['Activity', 'Support condition', 'Result']} flex={[3, 2, 1]} rows={seen.history.map((h) => [h.activity, h.support, h.result || '—'])} />
        <Text style={ui.quiet}>Independence is read from assessed work and the support recorded with it. It is never inferred from time spent, questions asked, typing speed or resources opened. Where the support given is not known, it is recorded as unknown.</Text>
      </Part>
    </Drawer>
  );
}
