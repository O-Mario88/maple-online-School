/** What a learner handed in from their Assignment Workspace, as they saw it before they submitted. */
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { openWorkFile } from '@/features/files/open-file';
import { learnerAssetSource } from '@/features/learner/records-api';
import { SolutionEditor } from '@/features/learner/work/editor/SolutionEditor';
import { CodeText } from '@/features/learner/work/panes/CodePane';
import { addressOf } from '@/features/learner/work/work-sample';
import { WorkButton } from '@/features/learner/work/WorkButton';
import { sizeText } from '@/features/learner/work/workspace';
import type { IconName } from '@/lib/icons';
import { toast } from '@/lib/toast';

import type { HandIn } from './grading-data';

const FILE_ICONS: Readonly<Record<HandIn['files'][number]['kind'], IconName>> = { text: 'doc', image: 'image', audio: 'mic', other: 'paperclip' };
const nothing = () => undefined;

/** `name` is the learner's, or "you" on their own page; `title` is the assignment's. */
export function HandInWork({ work, name, title }: { work: HandIn; name: string; title: string }) {
  const own = name === 'you';
  const about = own ? title : `${name} · ${title}`;
  const voice = own ? 'You explain your work' : `${name.split(' ')[0]} explains the work`;
  const open = (file: HandIn['files'][number]) => openWorkFile(file, { among: work.files, about, voice }).catch(() => toast(`Could not open ${file.name}. Please try again.`));
  return (
    <View style={styles.all}>
      {work.solution || work.finalAnswer ? (
        <View style={styles.paper}>
          <SolutionEditor solution={work.solution} finalAnswer={work.finalAnswer} picture={work.graph ? addressOf(learnerAssetSource(work.graph)) : ''} pictureName="" editable={false} full={false} onChange={nothing} onFull={nothing} />
        </View>
      ) : null}
      {work.code ? (
        <View style={styles.part}>
          <Type role="label">{`Code (${work.codeLanguage})`}</Type>
          <CodeText code={work.code} />
        </View>
      ) : null}
      {work.files.length > 0 ? (
        <View style={styles.part}>
          <Type role="label">{`Files from ${name}`}</Type>
          {work.files.map((f) => (
            <View key={f.key} style={styles.file}>
              <Icon name={FILE_ICONS[f.kind]} size={20} color={Maple.navy} />
              <View style={styles.grow}>
                <Type role="bodySecondary">{f.name}</Type>
                <Type role="meta">{sizeText(f.sizeBytes)}</Type>
              </View>
              <WorkButton label="Open" icon="eye" look="small" onPress={() => void open(f)} says={`Open ${f.name}`} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: Space.md },
  paper: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, overflow: 'hidden' },
  part: { gap: Space.xs },
  file: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border },
  grow: { flex: 1, minWidth: 0 },
});
