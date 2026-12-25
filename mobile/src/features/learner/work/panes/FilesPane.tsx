/** Files made in another app: documents, spreadsheets, slides, pictures and code. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space } from '@/constants/maple';
import { pickFiles } from '@/features/learner/exams/apply/documentFiles';
import { toast } from '@/lib/toast';

import type { Workspace } from '../useWorkspace';
import { card } from '../work-style';
import { WorkButton } from '../WorkButton';
import { sizeText } from '../workspace';

const ANY = ['*/*'];

export function FilesPane({ s }: { s: Workspace }) {
  const files = s.work.uploads.filter((u) => u.kind === 'file');
  const choose = async () => {
    try {
      const picked = await pickFiles(true, ANY);
      if (picked.length > 0) await s.add('file', picked);
    } catch {
      toast('Could not open your files. Please try again.');
    }
  };
  return (
    <View style={styles.pane}>
      {s.work.editable ? (
        <View style={styles.add}>
          <Icon name="folder" size={30} color={Maple.blue} strokeWidth={1.6} />
          <Text style={card.name}>Add a file</Text>
          <Text style={[card.text, styles.centre]}>A PDF, Word, Excel or PowerPoint document, a photo or a text file, up to 15 MB each and 10 in all.</Text>
          <WorkButton label="Choose files" icon="uploadTray" busy={s.busy === 'upload'} onPress={() => void choose()} />
        </View>
      ) : null}
      {files.length === 0 ? <Text style={card.quiet}>{s.work.editable ? 'No files yet.' : 'You didn’t add any files.'}</Text> : null}
      {files.map((u) => (
        <View key={u.id} style={[card.row, card.line, styles.file]}>
          <Icon name={u.content_type.startsWith('image/') ? 'image' : 'doc'} size={20} color={Maple.navy} />
          <View style={card.grow}>
            <Text style={card.text}>{u.filename}</Text>
            <Text style={card.quiet}>{sizeText(u.size_bytes)}</Text>
          </View>
          <WorkButton label="Open" icon="eye" look="small" onPress={() => void s.open({ path: u.path, name: u.filename })} says={`Open ${u.filename}`} />
          {s.work.editable ? <WorkButton label="Remove" icon="trash" look="small" onPress={() => void s.remove(u.id)} says={`Remove ${u.filename}`} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { gap: Space.md, padding: Space.sm },
  add: { alignItems: 'center', gap: Space.xs, padding: Space.lg, borderRadius: Radii.control, borderWidth: 1, borderStyle: 'dashed', borderColor: Maple.borderStrong, backgroundColor: Maple.subtle },
  centre: { textAlign: 'center', maxWidth: 440, marginBottom: Space.xs },
  file: { paddingTop: Space.sm },
});
