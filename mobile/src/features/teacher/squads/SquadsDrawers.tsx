/** The panels that open over the Study Squads page: a squad's set-up, its management, a full thread, a decision to confirm and a submission. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, PageButton, TextBox } from '@/features/learner/activity/parts';
import { Drawer, Facts, Part } from '@/features/teacher/marking/marking-parts';

import { NOTE_MAX, ThreadLine } from './ModerationTab';
import { CreateSquad, GroupLearners } from './SquadForms';
import { CASE_LABEL, type ChatState, decisionEffect, decisionLabel, type GroupTask, type ModerationCase, readyToOpen, setupSteps, type Squad, squadOf } from './squads-page';
import { ChatDot, StepMark } from './squads-parts';
import type { SquadsPageState } from './useSquadsPage';

const quietly = () => undefined;

function Setup({ s, squad, onClose }: { s: SquadsPageState; squad: Squad; onClose: () => void }) {
  const ready = readyToOpen(squad);
  const open = () => s.actions.setChat(squad.id, 'open', '').then(onClose).catch(quietly);
  return (
    <Drawer visible title="Before opening chat" subtitle={squad.name} onClose={onClose} footer={<PageButton label="Open the chat" icon="chat" disabled={!ready} onPress={open} />}>
      <Part title="What the chat needs" note="A squad’s chat stays closed until all of this is done.">
        <View>
          {setupSteps(squad).map((step, i) => (
            <View key={step.key} style={[ui.row, styles.step, i > 0 && ui.line]}>
              <StepMark done={step.done} />
              <Text style={[ui.text, ui.grow]}>{step.label}</Text>
              {step.key === 'moderator' && !step.done ? <PageButton look="quiet" label="Moderate this squad" onPress={() => s.actions.moderate(squad.id).catch(quietly)} /> : <Text style={ui.quiet}>{step.done ? 'Done' : 'To do'}</Text>}
            </View>
          ))}
        </View>
      </Part>
    </Drawer>
  );
}

function Manage({ s, squad, onClose }: { s: SquadsPageState; squad: Squad; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const turn = (chat: ChatState) => s.actions.setChat(squad.id, chat, reason.trim()).then(onClose).catch(quietly);
  const why = reason.trim() === '';
  return (
    <Drawer
      visible
      title={squad.name}
      subtitle={squad.topic}
      onClose={onClose}
      footer={
        <>
          {squad.chat === 'closed' ? null : <PageButton look="quiet" icon="lock" label="Close chat" disabled={why} onPress={() => turn('closed')} />}
          {squad.chat === 'open' ? <PageButton icon="pause" label="Pause chat" disabled={why} onPress={() => turn('paused')} /> : null}
          {squad.chat === 'paused' ? <PageButton icon="chat" label="Reopen chat" onPress={() => turn('open')} /> : null}
        </>
      }>
      <Part title="Chat">
        <ChatDot chat={squad.chat} />
        <TextBox label="Reason" placeholder="Why are you pausing or closing the chat?" value={reason} onChangeText={setReason} maxLength={NOTE_MAX} tall />
        <Text style={ui.quiet}>A reason is needed to pause or close the chat. It is kept in the activity log for moderators.</Text>
      </Part>
      <Part title={`Members (${squad.members.length})`}>
        {squad.members.map((m) => (
          <View key={m.name} style={ui.row}>
            <Face face={m.face} name={m.name} size={36} />
            <Text style={ui.strong}>{m.name}</Text>
          </View>
        ))}
      </Part>
    </Drawer>
  );
}

function Decide({ s, item, onClose }: { s: SquadsPageState; item: ModerationCase; onClose: () => void }) {
  const { decision, note } = s.cases.draft;
  const words = note.trim();
  if (!decision) return null;
  const needsNote = decision !== 'keep' && words === '';
  const label = decisionLabel(decision, item.kind);
  const confirm = () => s.actions.decide(item.id, decision, words).then(onClose).catch(quietly);
  return (
    <Drawer visible title="Review decision" subtitle={`${squadOf(s.view.squads, item.squad)?.name ?? ''} · ${CASE_LABEL[item.kind]}`} onClose={onClose} footer={<PageButton label={label} disabled={needsNote} onPress={confirm} />}>
      <Part title={label}>
        <Text style={ui.text}>{decisionEffect(decision, item.kind)}</Text>
        {item.thread.filter((m) => m.reported).map((m) => <ThreadLine key={m.id} m={m} kind={item.kind} />)}
      </Part>
      <Part title="Private note" note="Only moderators can read this.">
        <Text style={needsNote ? ui.error : ui.text}>{needsNote ? 'Write a private note first: go back and explain your decision.' : words || 'No note.'}</Text>
      </Part>
    </Drawer>
  );
}

function Submission({ s, task, onClose }: { s: SquadsPageState; task: GroupTask; onClose: () => void }) {
  return (
    <Drawer visible title={task.title} subtitle={squadOf(s.view.squads, task.squad)?.name} onClose={onClose}>
      <Part title="The squad’s submission">
        <Text style={ui.text}>{task.brief}</Text>
        <Text style={ui.strong}>{task.file || 'Not handed in yet.'}</Text>
      </Part>
      <Part title="Individual contributions" note="Each learner’s own part is assessed apart from the squad’s submission.">
        <Facts items={task.parts.map((p) => [`${p.by.name} · ${p.role}`, p.evidence || 'Pending'] as const)} />
      </Part>
    </Drawer>
  );
}

export function SquadsDrawers({ s }: { s: SquadsPageState }) {
  const d = s.drawer;
  const close = () => s.setDrawer(null);
  if (!d) return null;
  if (d.kind === 'create') return <CreateSquad s={s} onClose={close} />;
  if (d.kind === 'group') return <GroupLearners s={s} onClose={close} />;
  if ('squad' in d) {
    const squad = squadOf(s.view.squads, d.squad);
    if (!squad) return null;
    return d.kind === 'setup' ? <Setup s={s} squad={squad} onClose={close} /> : <Manage s={s} squad={squad} onClose={close} />;
  }
  if ('task' in d) {
    const task = s.view.tasks.find((t) => t.id === d.task);
    return task ? <Submission s={s} task={task} onClose={close} /> : null;
  }
  const item = s.view.cases.find((c) => c.id === d.case);
  if (!item) return null;
  if (d.kind === 'decide') return <Decide s={s} item={item} onClose={close} />;
  return (
    <Drawer visible title={squadOf(s.view.squads, item.squad)?.name ?? ''} subtitle="Full thread" onClose={close}>
      <View style={ui.stack}>
        {item.thread.map((m) => (
          <ThreadLine key={m.id} m={m} kind={item.kind} />
        ))}
      </View>
    </Drawer>
  );
}

const styles = StyleSheet.create({ step: { minHeight: 52, paddingVertical: Space.xs } });
