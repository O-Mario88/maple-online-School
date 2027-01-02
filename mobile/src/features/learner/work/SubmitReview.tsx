/** The Submit tab: everything that will go to the teacher, as they will see it, then the button that sends it. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Space } from '@/constants/maple';
import { hasWriting } from '@/lib/solution-text';

import { SendWork } from './SendWork';
import { SolutionEditor } from './editor/SolutionEditor';
import { CodeText } from './panes/CodePane';
import { Page, pageStyles } from './panes/uploads';
import { VivaPlayer } from './panes/VivaPane';
import { FileRow } from './SideCards';
import type { Workspace } from './useWorkspace';
import { card } from './work-style';
import { WorkButton } from './WorkButton';
import { clockText, CLOSED, missingText, whenText, type WorkTab } from './workspace';

const nothing = () => undefined;

function Part({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: React.ReactNode }) {
  return (
    <View style={[card.line, styles.part]}>
      <View style={styles.partHead}>
        <Text style={card.name} accessibilityRole="header">
          {title}
        </Text>
        {action && onAction ? <WorkButton label={action} icon="edit" look="small" onPress={onAction} says={`${action} ${title.toLowerCase()}`} /> : null}
      </View>
      {children}
    </View>
  );
}

export function SubmitReview({ s, onWork, onSent }: { s: Workspace; onWork: (tab: WorkTab) => void; onSent: () => void }) {
  const { work, typed } = s;
  const scans = work.uploads.filter((u) => u.kind === 'scan');
  const files = work.files.filter((f) => f.key.startsWith('upload-') && f.kind !== 'audio');
  const viva = work.uploads.find((u) => u.kind === 'voice');
  const wrote = hasWriting(typed.solution) || typed.final_answer.trim() !== '';
  const edit = (tab: WorkTab) => (work.editable ? { action: 'Edit', onAction: () => onWork(tab) } : {});

  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        {work.editable ? 'Review and submit' : 'What you handed in'}
      </Text>
      {work.submitted_at ? (
        <View style={[card.note, card.row]}>
          <Icon name="tick" size={18} color={Maple.successText} />
          <Text style={[card.text, card.grow]}>
            {`Submitted ${whenText(work.submitted_at)}${work.receipt_code ? `. Receipt ${work.receipt_code}` : ''}.${work.returned ? ' Your teacher returned it for changes.' : work.editable ? ' You can still change it and submit again before it is marked.' : ''}`}
          </Text>
        </View>
      ) : null}
      {work.editable ? <Text style={card.text}>This is everything your teacher will get. Check each part before you submit.</Text> : null}
      {wrote ? (
        <Part title="Typed solution" {...edit('text')}>
          <SolutionEditor solution={typed.solution} finalAnswer={typed.final_answer} picture={work.graph} pictureName="" editable={false} full={false} onChange={nothing} onFull={nothing} />
        </Part>
      ) : null}
      {scans.length > 0 ? (
        <Part title={`Scanned pages (${scans.length})`} {...edit('scanner')}>
          <View style={pageStyles.pages}>
            {scans.map((u, i) => (
              <Page key={u.id} upload={u} number={i + 1} s={s} large />
            ))}
          </View>
        </Part>
      ) : null}
      {typed.code.trim() ? (
        <Part title={`Code (${typed.code_language})`} {...edit('code')}>
          <CodeText code={typed.code} />
        </Part>
      ) : null}
      {files.length > 0 ? (
        <Part title={`Files (${files.length})`} {...edit('files')}>
          {files.map((f) => (
            <FileRow key={f.key} f={f} s={s}>
              <WorkButton label="Open" icon="eye" look="small" onPress={() => void s.open(f)} says={`Open ${f.name}`} />
            </FileRow>
          ))}
        </Part>
      ) : null}
      {viva ? (
        <Part title={`Viva (${clockText(viva.duration_secs)})`} {...edit('viva')}>
          <VivaPlayer upload={viva} s={s} />
        </Part>
      ) : null}
      {work.editable ? (
        <View style={[card.line, styles.send]}>
          {work.closed ? <Text style={card.text}>{CLOSED}</Text> : null}
          {!work.closed && s.missing.length > 0 ? (
            <>
              <Text style={card.text}>{missingText(s.missing)}</Text>
              <WorkButton label={s.missing[0] === 'work' ? 'Go to my work' : s.missing[0] === 'unsent' ? 'Go to my viva' : 'Record viva'} icon={s.missing[0] === 'work' ? 'squarePen' : 'mic'} look="quiet" onPress={() => onWork(s.missing[0] === 'work' ? 'text' : 'viva')} />
            </>
          ) : null}
          <SendWork s={s} onSent={onSent} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  part: { gap: Space.xs, paddingTop: Space.sm },
  partHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  send: { gap: Space.sm, paddingTop: Space.md },
});
