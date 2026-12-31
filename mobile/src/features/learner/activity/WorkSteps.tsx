/**
 * The four steps of the first part: Understand, Plan, Solve and Reflect. Each is the light-blue box of Edwin's
 * design with its own questions; what the learner writes stays in the draft until it is saved or handed in.
 */
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { CHECKS, type CheckKey, REFLECT_BEFORE, STRATEGIES, type StrategyKey, takesFiles, type TaskResource, WORK_LIMITS, type WorkFile, type Support } from './activity-page';
import { ui } from './page-style';
import { IconTap, LinkButton, Numbered, PageButton, TextBox } from './parts';
import type { ActivityPageState } from './useActivityPage';

/** What an empty box suggests writing; nothing under examination conditions. */
const hint = (support: Support, text: string) => (support.exam ? undefined : text);

/** The teacher's prompt. Under light support it stays folded until the learner asks for it. */
function Prompt({ text, folded }: { text: string; folded: boolean }) {
  const [open, setOpen] = useState(!folded);
  if (!text) return null;
  return open ? <Text style={styles.prompt}>{text}</Text> : <LinkButton label="Show a prompt" icon="chevronDown" onPress={() => setOpen(true)} />;
}

function StepBox({ icon, title, lead, prompt, folded, children }: { icon: IconName; title: string; lead?: string; prompt: string; folded: boolean; children: ReactNode }) {
  return (
    <View style={styles.box}>
      <View style={ui.titleRow}>
        <Icon name={icon} size={24} color={Maple.gold} />
        <Text style={ui.title} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {lead ? <Text style={ui.text}>{lead}</Text> : null}
      <Prompt text={prompt} folded={folded} />
      {children}
    </View>
  );
}

/** The files attached to one box, and the two ways to add one, where the page can keep files. */
function useFiles(s: ActivityPageState, where: string) {
  const attach = takesFiles(s.view.support, where) ? s.attach : null;
  const files = s.view.files.filter((f) => f.where === where);
  const tools =
    attach && s.view.editable ? (
      <>
        <IconTap icon="paperclip" label="Attach a file" onPress={() => attach(where, 'file')} />
        <IconTap icon="camera" label="Take a photo of your work" onPress={() => attach(where, 'camera')} />
      </>
    ) : undefined;
  return { tools, list: <Files files={files} adding={s.adding === where} onOpen={s.openFile} onRemove={s.view.editable ? s.removeFile : null} /> };
}

interface FilesProps {
  readonly files: readonly WorkFile[];
  /** A file for this box is on its way to Maple. */
  readonly adding: boolean;
  readonly onOpen: ((file: WorkFile) => void) | null;
  readonly onRemove: ((id: number) => void) | null;
}

export function Files({ files, adding, onOpen, onRemove }: FilesProps) {
  if (files.length === 0 && !adding) return null;
  return (
    <View style={ui.wrap}>
      {files.map((f) => (
        <View key={f.id} style={styles.file}>
          <Icon name="doc" size={16} color={Maple.blueText} />
          {onOpen ? (
            <Tap onPress={() => onOpen(f)} label={`Open ${f.name}`} style={styles.fileOpen}>
              <Text style={[ui.quiet, styles.fileName]} numberOfLines={1}>
                {f.name}
              </Text>
            </Tap>
          ) : (
            <Text style={[ui.quiet, styles.fileName]} numberOfLines={1}>
              {f.name}
            </Text>
          )}
          {onRemove ? (
            <Tap onPress={() => onRemove(f.id)} label={`Remove ${f.name}`} style={styles.fileRemove}>
              <Icon name="close" size={14} color={Maple.secondary} />
            </Tap>
          ) : null}
        </View>
      ))}
      {adding ? (
        <Text style={ui.quiet} accessibilityLiveRegion="polite">
          Adding your file
        </Text>
      ) : null}
    </View>
  );
}

export function Understand({ s, prompt }: { s: ActivityPageState; prompt: string }) {
  const { draft, change, view } = s;
  const files = useFiles(s, 'information');
  const set = (next: Partial<typeof draft.understand>) => change({ understand: { ...draft.understand, ...next } });
  return (
    <StepBox icon="bulb" title="Understand the problem" prompt={prompt} folded={view.support.folded}>
      <View style={ui.stack}>
        {view.tasks.map((task, i) => (
          <Numbered key={i} number={i + 1} prompt={task} />
        ))}
      </View>
      <TextBox label="What are you being asked to do?" placeholder={hint(view.support, 'Explain the task in your own words...')} tall maxLength={WORK_LIMITS.understand} editable={view.editable} value={draft.understand.task} onChangeText={(task) => set({ task })} />
      <TextBox label="What information matters?" placeholder={hint(view.support, 'Identify the key facts and limits...')} maxLength={WORK_LIMITS.understand} editable={view.editable} value={draft.understand.information} onChangeText={(information) => set({ information })} tools={files.tools} />
      {files.list}
    </StepBox>
  );
}

export function Plan({ s, prompt }: { s: ActivityPageState; prompt: string }) {
  const { draft, change, view } = s;
  const plan = draft.plan;
  const set = (next: Partial<typeof plan>) => change({ plan: { ...plan, ...next } });
  const offered = STRATEGIES.filter((st) => view.support.strategies.includes(st.key));
  const toggle = (key: StrategyKey) => set({ strategies: plan.strategies.includes(key) ? plan.strategies.filter((k) => k !== key) : [...plan.strategies, key] });
  return (
    <StepBox icon="map" title="Plan your approach" lead="How will you solve this problem?" prompt={prompt} folded={view.support.folded}>
      {offered.length > 0 ? (
        <>
          <View style={ui.stackTight}>
            <Text style={ui.label}>Choose your strategy</Text>
            <Text style={ui.quiet}>Pick one or more.</Text>
          </View>
          <View style={styles.strategies}>
            {offered.map((st) => {
              const on = plan.strategies.includes(st.key);
              return (
                <Tap key={st.key} role="checkbox" checked={on} disabled={!view.editable} onPress={() => toggle(st.key)} label={`${st.label}. ${st.hint}`} style={[styles.strategy, on && styles.strategyOn]} hoverStyle={styles.strategyHover}>
                  <Icon name={st.icon} size={22} color={on ? Maple.blue : Maple.secondary} />
                  <View style={ui.grow}>
                    <Text style={ui.label}>{st.label}</Text>
                    <Text style={ui.quiet}>{st.hint}</Text>
                  </View>
                  {on ? <Icon name="check" size={18} color={Maple.blue} /> : null}
                </Tap>
              );
            })}
          </View>
        </>
      ) : null}
      <TextBox label="Why have you chosen this approach?" placeholder={hint(view.support, 'Say why this method fits the problem...')} tall maxLength={WORK_LIMITS.planText} editable={view.editable} value={plan.why} onChangeText={(why) => set({ why })} />
      <View style={ui.stack}>
        <Text style={ui.label}>Outline your plan</Text>
        {plan.steps.map((text, i) => (
          <Numbered key={i} number={i + 1} prompt="">
            <TextBox
              label={`Step ${i + 1}`}
              hideLabel
              placeholder={hint(view.support, i === 0 ? 'Enter your first action...' : 'Enter your next action...')}
              maxLength={WORK_LIMITS.planStep}
              editable={view.editable}
              value={text}
              onChangeText={(next) => set({ steps: plan.steps.map((t, j) => (j === i ? next : t)) })}
            />
          </Numbered>
        ))}
        {view.editable && plan.steps.length < WORK_LIMITS.planSteps ? <LinkButton label="Add another step" icon="plus" onPress={() => set({ steps: [...plan.steps, ''] })} /> : null}
      </View>
      <TextBox label="What do you expect to find?" placeholder={hint(view.support, 'Make a prediction before you calculate...')} tall maxLength={WORK_LIMITS.planText} editable={view.editable} value={plan.prediction} onChangeText={(prediction) => set({ prediction })} />
    </StepBox>
  );
}

/** What the teacher put with a task to read or watch while doing it. A preview shows its name alone. */
function Resource({ resource }: { resource: TaskResource }) {
  const says = `Resource: ${resource.title}`;
  if (!resource.href) return <Text style={ui.quiet}>{says}</Text>;
  return <LinkButton label={says} says={`Open the resource ${resource.title}`} icon="book" lead onPress={() => router.push(resource.href as never)} />;
}

function Task({ s, index, prompt }: { s: ActivityPageState; index: number; prompt: string }) {
  const { draft, change, view } = s;
  const files = useFiles(s, `task:${index + 1}`);
  const resource = view.taskResources[index];
  return (
    <Numbered number={index + 1} prompt={prompt}>
      <Prompt text={view.support.taskPrompts[index] ?? ''} folded={view.support.folded} />
      {resource ? <Resource resource={resource} /> : null}
      <TextBox
        label={`Your answer to task ${index + 1}`}
        hideLabel
        placeholder={hint(view.support, 'Show your working and your answer...')}
        tall
        maxLength={WORK_LIMITS.answer}
        editable={view.editable}
        value={draft.solve.answers[index] ?? ''}
        onChangeText={(text) => change({ solve: { ...draft.solve, answers: draft.solve.answers.map((a, i) => (i === index ? text : a)) } })}
        tools={files.tools}
      />
      {files.list}
    </Numbered>
  );
}

/** "I'm stuck": say what is not working, pick another strategy and say why. It is recorded, never marked down. */
function Stuck({ s }: { s: ActivityPageState }) {
  const { draft, change, view } = s;
  const [open, setOpen] = useState(false);
  const [notWorking, setNotWorking] = useState('');
  const [strategy, setStrategy] = useState<StrategyKey | null>(null);
  const [why, setWhy] = useState('');
  const changes = draft.solve.changes;
  // Where the teacher offers no strategies, a change is still recorded, as the learner's own.
  const others = STRATEGIES.filter((st) => (view.support.strategies.length > 0 ? view.support.strategies.includes(st.key) : st.key === 'own'));
  const label = (key: StrategyKey) => STRATEGIES.find((st) => st.key === key)?.label ?? key;
  const record = () => {
    if (!strategy) return;
    const strategies = draft.plan.strategies.includes(strategy) ? draft.plan.strategies : [...draft.plan.strategies, strategy];
    change({ plan: { ...draft.plan, strategies }, solve: { ...draft.solve, changes: [...changes, { notWorking: notWorking.trim(), strategy, why: why.trim() }] } });
    setOpen(false);
    setNotWorking('');
    setStrategy(null);
    setWhy('');
  };
  return (
    <View style={[styles.stuck, ui.stack]}>
      <View style={ui.between}>
        <View style={[ui.grow, ui.stackTight]}>
          <Text style={ui.label}>Stuck?</Text>
          <Text style={ui.quiet}>Try another approach. Changing your approach never costs marks, and your earlier work stays.</Text>
        </View>
        {view.editable && !open && draft.solve.changes.length < WORK_LIMITS.changes ? <PageButton label="I’m stuck" icon="restart" look="quiet" onPress={() => setOpen(true)} /> : null}
      </View>
      {changes.map((c, i) => (
        <Text key={i} style={ui.text}>{`Changed to ${label(c.strategy).toLowerCase()}${c.why ? `: ${c.why}` : '.'}`}</Text>
      ))}
      {open ? (
        <View style={ui.stack}>
          <TextBox label="What is not working?" placeholder="Describe where you got stuck..." tall maxLength={WORK_LIMITS.changeText} value={notWorking} onChangeText={setNotWorking} />
          <View style={ui.stackTight} accessibilityRole="radiogroup" accessibilityLabel="Choose another strategy">
            <Text style={ui.label}>Choose another strategy</Text>
            <View style={ui.wrap}>
              {others.map((st) => (
                <Tap key={st.key} role="radio" checked={strategy === st.key} onPress={() => setStrategy(st.key)} label={st.label} style={[styles.pick, strategy === st.key && styles.pickOn]} hoverStyle={styles.strategyHover}>
                  <Text style={strategy === st.key ? ui.strong : ui.text}>{st.label}</Text>
                </Tap>
              ))}
            </View>
          </View>
          <TextBox label="Why are you changing your approach?" placeholder="Say what you expect to work better..." maxLength={WORK_LIMITS.changeText} value={why} onChangeText={setWhy} />
          <View style={ui.wrap}>
            <PageButton label="Record the change" disabled={!strategy} onPress={record} />
            <PageButton label="Cancel" look="quiet" onPress={() => setOpen(false)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function Solve({ s, prompt }: { s: ActivityPageState; prompt: string }) {
  const { draft, change, view } = s;
  const checks = CHECKS.filter((c) => view.support.checks.includes(c.key));
  const tick = (key: CheckKey) => change({ solve: { ...draft.solve, checks: draft.solve.checks.includes(key) ? draft.solve.checks.filter((k) => k !== key) : [...draft.solve.checks, key] } });
  return (
    <StepBox icon="squarePen" title="Solve and show your working" prompt={prompt} folded={view.support.folded}>
      {view.tasks.map((task, i) => (
        <Task key={i} s={s} index={i} prompt={task} />
      ))}
      {view.support.exam ? null : <Stuck s={s} />}
      {checks.length > 0 ? (
        <View style={ui.stack}>
          <Text style={ui.label}>Check your work</Text>
          {checks.map((c) => {
            const on = draft.solve.checks.includes(c.key);
            return (
              <Tap key={c.key} role="checkbox" checked={on} disabled={!view.editable} onPress={() => tick(c.key)} label={c.label} style={styles.check}>
                <View style={[styles.tickBox, on && styles.tickBoxOn]}>{on ? <Icon name="tick" size={14} color={Maple.white} strokeWidth={3} /> : null}</View>
                <Text style={[ui.text, ui.grow]}>{c.label}</Text>
              </Tap>
            );
          })}
        </View>
      ) : null}
    </StepBox>
  );
}

export function Reflect({ s, prompt }: { s: ActivityPageState; prompt: string }) {
  const { draft, change, view } = s;
  return (
    <StepBox icon="eye" title="Reflect on your work" lead="Look back before you submit." prompt={prompt} folded={view.support.folded}>
      {REFLECT_BEFORE.map((q) => (
        <TextBox key={q.key} label={q.label} placeholder={hint(view.support, q.placeholder)} tall maxLength={WORK_LIMITS.reflect} editable={view.editable} value={draft.reflect[q.key] ?? ''} onChangeText={(text) => change({ reflect: { ...draft.reflect, [q.key]: text } })} />
      ))}
    </StepBox>
  );
}

const styles = StyleSheet.create({
  box: { gap: Space.md, padding: Space.lg, borderRadius: Radii.tile, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  prompt: { ...TypeScale.bodySecondary, color: Maple.navy },
  strategies: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  strategy: { flexGrow: 1, flexBasis: 220, flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  strategyOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSelected },
  strategyHover: { borderColor: Maple.blue },
  stuck: { padding: Space.md, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pick: { paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pickOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSelected },
  check: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 32 },
  tickBox: { width: 22, height: 22, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center' },
  tickBoxOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  file: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingLeft: Space.xs, paddingRight: Space.xxs, paddingVertical: Space.xxs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  fileName: { maxWidth: 220 },
  fileOpen: { minHeight: 24, justifyContent: 'center', flexShrink: 1 },
  fileRemove: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
});
