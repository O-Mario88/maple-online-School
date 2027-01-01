/** The learner's checklist, what will go in, and where the work stands. */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, MarkTile, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { RubricSheet } from './RubricSheet';
import { SendWork } from './SendWork';
import type { Workspace } from './useWorkspace';
import { card } from './work-style';
import { WorkButton } from './WorkButton';
import { clockText, CLOSED, type PageTab, sizeText, tabFor, takesViva, type WorkFile, type WorkTab } from './workspace';

const STATES = {
  due: { label: 'Not started', color: Maple.navy, background: Maple.blueSelected },
  draft: { label: 'Draft', color: MarkTile.gold.fg, background: Maple.goldSoft },
  submitted: { label: 'Submitted', color: Maple.successText, background: Maple.successSoft },
  graded: { label: 'Marked', color: Maple.successText, background: Maple.successSoft },
} as const;

export interface SideProps {
  readonly s: Workspace;
  readonly onTab: (tab: PageTab) => void;
  readonly onWork: (tab: WorkTab) => void;
}

export function ChecklistCard({ s, tab, onTab, onWork }: SideProps & { tab: PageTab }) {
  const { work, checklist } = s;
  const recorded = work.uploads.some((u) => u.kind === 'voice');
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Assignment checklist
      </Text>
      <View style={styles.checks}>
        {checklist.map((c) => {
          const byHand = c.key !== 'viva' && work.editable;
          return (
            <Pressable
              key={c.key}
              style={[card.row, card.line, styles.check]}
              onPress={() => (byHand ? s.tick(c.key, !c.done) : onWork('viva'))}
              disabled={!work.editable}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: c.done, disabled: !work.editable }}
              accessibilityLabel={`${c.title}. ${c.sub}`}>
              <View style={[styles.circle, c.done && styles.circleDone]}>{c.done ? <Icon name="tick" size={14} color={Maple.white} strokeWidth={3} /> : null}</View>
              <View style={card.grow}>
                <Text style={card.name}>{c.title}</Text>
                <Text style={card.text}>{c.sub}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {work.editable ? (
        <View style={[card.line, styles.buttons]}>
          {work.closed && tab !== 'submit' ? <Text style={card.text}>{CLOSED}</Text> : null}
          {takesViva(work) ? <WorkButton label={recorded ? 'Record viva again' : 'Record viva'} icon="mic" onPress={() => onWork('viva')} /> : null}
          {tab === 'submit' ? <SendWork s={s} /> : <WorkButton label="Submit assignment" icon="uploadTray" disabled={!s.canSubmit} onPress={() => onTab('submit')} />}
        </View>
      ) : null}
    </View>
  );
}

const FILE_ICONS: Readonly<Record<WorkFile['kind'], IconName>> = { text: 'doc', image: 'image', audio: 'mic', other: 'paperclip' };

export function fileMeta(f: WorkFile): string {
  if (f.kind === 'audio') return `${clockText(f.duration_secs)} · ${sizeText(f.size_bytes)}`;
  return sizeText(f.size_bytes);
}

export function FileRow({ f, s, children }: { f: WorkFile; s: Workspace; children?: React.ReactNode }) {
  return (
    <View style={[card.row, card.line, styles.file]}>
      <Icon name={FILE_ICONS[f.kind]} size={20} color={Maple.navy} />
      <Pressable style={card.grow} onPress={() => void s.open(f)} accessibilityRole="link" accessibilityLabel={`Open ${f.name}`}>
        <Text style={card.text}>{f.name}</Text>
        <Text style={card.quiet}>{fileMeta(f)}</Text>
      </Pressable>
      {children}
    </View>
  );
}

export function FilesCard({ s, onWork }: SideProps) {
  const { files, editable } = s.work;
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        {editable ? 'Files to submit' : 'Files submitted'}
      </Text>
      {files.length === 0 ? <Text style={card.quiet}>What you type, scan, upload or record appears here.</Text> : null}
      {files.map((f) => (
        <FileRow key={f.key} f={f} s={s}>
          {editable ? <WorkButton label="Edit" icon="edit" look="small" onPress={() => onWork(tabFor(f))} says={`Edit ${f.name}`} /> : <WorkButton label="Open" icon="eye" look="small" onPress={() => void s.open(f)} says={`Open ${f.name}`} />}
        </FileRow>
      ))}
    </View>
  );
}

function Detail({ icon, label, value }: { icon: IconName; label: string; value: React.ReactNode }) {
  return (
    <View style={[card.row, card.line, styles.detail]}>
      <Icon name={icon} size={20} color={Maple.navy} />
      <Text style={[card.text, card.grow]}>{label}</Text>
      {typeof value === 'string' ? <Text style={styles.value}>{value}</Text> : value}
    </View>
  );
}

export function DetailsCard({ s }: { s: Workspace }) {
  const [rubric, setRubric] = useState(false);
  const { work } = s;
  const state = STATES[work.status];
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Submission details
      </Text>
      <Detail icon="doc" label="Status" value={<Text style={[styles.state, { color: state.color, backgroundColor: state.background }]}>{state.label}</Text>} />
      <Detail icon="sync" label="Attempts" value={`${work.attempts_used} / ${work.attempts_max}`} />
      {work.receipt_code ? <Detail icon="receipt" label="Receipt" value={work.receipt_code} /> : null}
      <Pressable onPress={() => setRubric(true)} accessibilityRole="button" accessibilityLabel={`${work.assessment_label}: how your work is marked`}>
        <Detail icon="book" label={work.assessment_label} value={<Icon name="arrowRight" size={20} color={Maple.navy} />} />
      </Pressable>
      {work.weight ? <Detail icon="balance" label="Weight" value={work.weight} /> : null}
      <RubricSheet visible={rubric} title={work.assessment_label} rubric={work.rubric} onClose={() => setRubric(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  checks: { gap: 0 },
  check: { paddingVertical: Space.sm, alignItems: 'center' },
  circle: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, borderWidth: 1.5, borderColor: Maple.blueLine },
  circleDone: { borderColor: Maple.success, backgroundColor: Maple.success },
  buttons: { gap: Space.sm, paddingTop: Space.sm },
  file: { paddingTop: Space.sm, paddingBottom: Space.xxs },
  detail: { minHeight: 40, paddingTop: Space.xs },
  value: { ...TypeScale.label, color: Maple.navy },
  state: { ...TypeScale.label, overflow: 'hidden', paddingHorizontal: Space.sm, paddingVertical: 2, borderRadius: Radii.pill },
});
