/** The panels that open over the Study Squads page: a squad's set-up, a full thread, a decision to confirm and a submission. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { Drawer, Facts, Part } from '@/features/teacher/marking/marking-parts';

import { OpenFromClass } from './FromClass';
import { InviteLearners } from './InviteLearners';
import { NOTE_MAX, ThreadLine } from './ModerationTab';
import { CancelSession, CloseSession, MoveSession, PlanSession } from './SessionForms';
import { CreateSquad, GroupLearners } from './SquadForms';
import { CASE_LABEL, type ChatState, decisionEffect, decisionLabel, type GroupTask, type ModerationCase, readyToOpen, setupSteps, type Squad, squadNameOf, squadOf } from './squads-page';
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

/** Pausing or closing a chat, with the reason the log keeps. */
function Chat({ s, squad, onClose }: { s: SquadsPageState; squad: Squad; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const why = reason.trim();
  const turn = (chat: ChatState) => s.actions.setChat(squad.id, chat, why).then(onClose).catch(quietly);
  return (
    <Drawer
      visible
      title="Pause or close the chat"
      subtitle={squad.name}
      onClose={onClose}
      footer={
        <>
          <PageButton look="quiet" icon="lock" label="Close chat" disabled={why === ''} onPress={() => turn('closed')} />
          {squad.chat === 'open' ? <PageButton icon="pause" label="Pause chat" disabled={why === ''} onPress={() => turn('paused')} /> : null}
        </>
      }>
      <Part title="Chat">
        <ChatDot chat={squad.chat} />
        <Text style={ui.text}>While the chat is paused or closed, the squad can read it and nobody but you can write.</Text>
        <TextBox label="Reason" placeholder="Why are you pausing or closing the chat?" value={reason} onChangeText={setReason} maxLength={NOTE_MAX} tall />
        <Text style={ui.quiet}>A reason is needed. It is kept in the activity log for moderators.</Text>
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
    <Drawer visible title="Review decision" subtitle={`${squadNameOf(s.view.squads, item)} · ${CASE_LABEL[item.kind]}`} onClose={onClose} footer={<PageButton label={label} disabled={needsNote} onPress={confirm} />}>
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
        {task.report ? <Text style={ui.text}>{task.report}</Text> : null}
      </Part>
      <Part title="Individual contributions" note="Each learner’s own part is assessed apart from the squad’s submission.">
        <Facts items={task.parts.map((p) => [`${p.by.name} · ${p.role}`, p.words || p.evidence || 'Pending'] as const)} />
      </Part>
    </Drawer>
  );
}

const SESSION_FORM = { moveSession: MoveSession, cancelSession: CancelSession, closeSession: CloseSession } as const;

export function SquadsDrawers({ s }: { s: SquadsPageState }) {
  const d = s.drawer;
  const close = () => s.setDrawer(null);
  if (!d) return null;
  if (d.kind === 'create') return <CreateSquad s={s} onClose={close} />;
  if (d.kind === 'group') return <GroupLearners s={s} onClose={close} />;
  if (d.kind === 'planSession') return <PlanSession s={s} squad={d.plan} onClose={close} />;
  if (d.kind === 'invite') {
    const { room } = s.view;
    const squad = room && squadOf(s.view.squads, room.squad);
    return room && squad ? <InviteLearners s={s} squad={squad} room={room} onClose={close} /> : null;
  }
  if (d.kind === 'fromClass') {
    const offer = s.view.offers.find((o) => o.session === d.session);
    return offer ? <OpenFromClass s={s} offer={offer} onClose={close} /> : null;
  }
  if ('session' in d) {
    const session = s.view.sessions.find((e) => e.id === d.session);
    if (!session) return null;
    const Form = SESSION_FORM[d.kind];
    return <Form s={s} session={session} onClose={close} />;
  }
  if ('squad' in d) {
    const squad = squadOf(s.view.squads, d.squad);
    if (!squad) return null;
    return d.kind === 'chat' ? <Chat s={s} squad={squad} onClose={close} /> : <Setup s={s} squad={squad} onClose={close} />;
  }
  if ('task' in d) {
    const task = s.view.tasks.find((t) => t.id === d.task);
    return task ? <Submission s={s} task={task} onClose={close} /> : null;
  }
  const item = s.view.cases.find((c) => c.id === d.case);
  if (!item) return null;
  if (d.kind === 'decide') return <Decide s={s} item={item} onClose={close} />;
  return (
    <Drawer visible title={squadNameOf(s.view.squads, item)} subtitle="Full thread" onClose={close}>
      <View style={ui.stack}>
        {item.thread.map((m) => (
          <ThreadLine key={m.id} m={m} kind={item.kind} />
        ))}
      </View>
    </Drawer>
  );
}

const styles = StyleSheet.create({ step: { minHeight: 52, paddingVertical: Space.xs } });
