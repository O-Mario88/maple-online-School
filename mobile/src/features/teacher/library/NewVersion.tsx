/** Adding a corrected copy of a library file (approved by Edwin, 30 December 2026). The version before it is kept. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui/controls';
import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { CheckRow, Drawer, Problem } from '@/features/teacher/marking/marking-parts';
import { fileSize } from '@/lib/format/file-size';
import type { PickedFile } from '@/lib/pick-file';

import { type FileVersion, openInWork, type UsedIn, versionNote, WHAT_CHANGED_MAX } from './file-versions';

interface NewVersionProps {
  readonly title: string;
  readonly versions: readonly FileVersion[];
  readonly used: UsedIn;
  readonly pick: () => Promise<PickedFile | null>;
  /** Resolves to a problem to show, or null once the version is kept. */
  readonly add: (v: { file: PickedFile; whatChanged: string; openInWork: boolean }) => Promise<string | null>;
  readonly onClose: () => void;
}

export function NewVersion({ title, versions, used, pick, add, onClose }: NewVersionProps) {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [changed, setChanged] = useState('');
  const [inWork, setInWork] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const next = (versions[0]?.version ?? 0) + 1;
  const offer = openInWork(next, used);

  const choose = async () => {
    try {
      const picked = await pick();
      if (picked) {
        setFile(picked);
        setProblem(null);
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'That file could not be opened.');
    }
  };
  const send = async () => {
    if (!file) return;
    const says = await add({ file, whatChanged: changed.trim(), openInWork: offer !== null && inWork });
    if (says) setProblem(says);
    else onClose();
  };

  return (
    <Drawer visible title={`Add a new version of ${title}`} onClose={onClose}>
      <Tap onPress={() => void choose()} label={file ? `Choose another file instead of ${file.name}` : 'Choose the corrected file'} style={styles.file} hoverStyle={styles.fileHover}>
        <Icon name="doc" size={20} color={Maple.navy} />
        <Text style={[ui.label, styles.name]} numberOfLines={2}>
          {file ? file.name : 'Choose the corrected file'}
        </Text>
        {file ? <Text style={ui.quiet}>{fileSize(file.blob.size)}</Text> : null}
      </Tap>
      <TextBox label="What changed" placeholder="For example: question 4 had the wrong total." value={changed} onChangeText={setChanged} maxLength={WHAT_CHANGED_MAX} tall />
      <View>
        <VersionRow name={`Version ${next}`} line="This file" badge="New" fresh />
        {versions.map((v) => (
          <VersionRow key={v.version} name={`Version ${v.version}`} line={v.line} badge={v.badge} ruled />
        ))}
      </View>
      {offer ? <CheckRow label={offer} checked={inWork} onChange={setInWork} /> : null}
      <View style={styles.note}>
        <Text style={ui.text}>{versionNote(used)}</Text>
      </View>
      <Problem says={problem} />
      <PageButton block label={`Add version ${next}`} disabled={!file || changed.trim() === ''} onPress={send} />
    </Drawer>
  );
}

function VersionRow({ name, line, badge, fresh, ruled }: { name: string; line: string; badge: string; fresh?: boolean; ruled?: boolean }) {
  return (
    <View style={[styles.version, ruled && styles.ruled]}>
      <View style={ui.grow}>
        <Text style={ui.label}>{name}</Text>
        <Text style={ui.quiet}>{line}</Text>
      </View>
      {badge ? (
        <View style={[styles.badge, fresh && styles.badgeNew]}>
          <Text style={[styles.badgeText, fresh && styles.badgeTextNew]}>{badge}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  file: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, padding: Space.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: Maple.muted, borderRadius: Radii.controlLarge },
  fileHover: { backgroundColor: Maple.blueSoft },
  name: { flexShrink: 1 },
  version: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm },
  ruled: { borderTopWidth: 1, borderTopColor: Maple.blueLine },
  badge: { paddingHorizontal: Space.xs, paddingVertical: 4, borderRadius: Radii.control, backgroundColor: Maple.successSoft },
  badgeNew: { backgroundColor: Maple.blueSoft },
  badgeText: { fontSize: 14, fontWeight: '600', color: Maple.successText },
  badgeTextNew: { color: Maple.blue },
  note: { padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
});
