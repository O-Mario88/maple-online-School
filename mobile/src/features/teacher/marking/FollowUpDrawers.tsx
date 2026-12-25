/** Moving a follow-up to another day, and cancelling one. Neither leaves the learner's submission. */
import { useState } from 'react';
import { Text, View } from 'react-native';

import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { parseDay, shortDayMonth, typedDay } from '@/lib/format/dates';

import { CANCEL_REASONS, cancelRule, FOLLOW_UP_STATUS, type FollowUp } from './marking-page';
import { CheckRow, Drawer, Facts, Inner, Part, SelectBox } from './marking-parts';
import type { MarkingPageState } from './useMarkingPage';

const REASONS = CANCEL_REASONS.map((r) => ({ key: r, label: r }));
const SCOPES = [
  { key: 'one', label: 'This activity only' },
  { key: 'plan', label: 'Everything of the plan still outstanding' },
] as const;

interface FollowUpDrawerProps {
  readonly s: MarkingPageState;
  readonly followUp: FollowUp;
  readonly learner: string;
}

const about = (f: FollowUp) => [['Activity', f.title], ['Kind', f.kind], ['Due', shortDayMonth(f.due)], ['Status', FOLLOW_UP_STATUS[f.status]]] as const;

export function RescheduleDrawer({ s, followUp, learner }: FollowUpDrawerProps) {
  const [typed, setTyped] = useState(() => typedDay(followUp.due));
  const day = parseDay(typed);
  const close = () => s.setDrawer(null);
  const save = async () => {
    if ('error' in day) return;
    await s.actions.reschedule(followUp.id, day.day);
    close();
  };
  const footer = (
    <>
      <PageButton look="quiet" label="Cancel" onPress={close} />
      <PageButton label="Save new date" disabled={'error' in day || day.day === followUp.due} onPress={save} />
    </>
  );
  return (
    <Drawer visible title="Reschedule follow-up" subtitle={learner} onClose={close} footer={footer}>
      <Part title="Follow-up">
        <Facts items={about(followUp)} />
      </Part>
      <Part title="New due date">
        <TextBox label="New due date" hideLabel value={typed} onChangeText={setTyped} placeholder="DD/MM/YYYY" keyboardType="numbers-and-punctuation" />
        {'error' in day ? <Text style={ui.error}>{day.error}</Text> : <Text style={ui.quiet}>The learner’s calendar and learning plan follow the new date.</Text>}
      </Part>
    </Drawer>
  );
}

export function CancelDrawer({ s, followUp, learner }: FollowUpDrawerProps) {
  const [reason, setReason] = useState('');
  const [scope, setScope] = useState<'one' | 'plan'>('one');
  const [replace, setReplace] = useState(false);
  const first = learner.split(' ')[0];
  const rule = cancelRule(followUp.status);
  const close = () => s.setDrawer(null);
  const cancel = async () => {
    await s.actions.cancel(followUp.id, { reason, scope });
    s.setDrawer(replace ? { kind: 'schedule' } : null);
  };
  const footer = (
    <>
      <PageButton look="quiet" label="Keep Follow-up" onPress={close} />
      <PageButton label="Cancel Follow-up" disabled={reason === '' || !rule.can} onPress={cancel} />
    </>
  );
  return (
    <Drawer visible title="Cancel follow-up" subtitle={learner} onClose={close} footer={footer}>
      <Part title="Follow-up">
        <Facts items={about(followUp)} />
      </Part>
      <Part title="Cancellation reason">
        <SelectBox label="Cancellation reason" value={reason} options={REASONS} onChange={setReason} />
      </Part>
      <Part title="What to cancel">
        <View accessibilityRole="radiogroup" accessibilityLabel="What to cancel">
          {SCOPES.map((o) => (
            <CheckRow radio key={o.key} label={o.label} checked={scope === o.key} onChange={() => setScope(o.key)} />
          ))}
        </View>
      </Part>
      <Part title="Impact preview">
        <Inner>
          <Text style={ui.text}>{`Cancelling this follow-up will remove the outstanding requirement from ${first}’s active learning plan and calendar. Completed work and previous assessment evidence will be preserved.`}</Text>
          <Text style={ui.quiet}>{`${rule.says}. A cancelled follow-up is never counted as a failed assessment.`}</Text>
        </Inner>
      </Part>
      <Part title="Optional replacement">
        <CheckRow label="Schedule an alternative activity" detail="Opens Schedule follow-up once this one is cancelled." checked={replace} onChange={setReplace} />
      </Part>
    </Drawer>
  );
}
