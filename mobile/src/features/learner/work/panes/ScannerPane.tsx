/** Written work on paper: photograph it, or upload photos or a PDF of it. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space } from '@/constants/maple';
import { pickFiles } from '@/features/learner/exams/apply/documentFiles';
import type { LocalFile } from '@/lib/network/feedback-media';
import { toast } from '@/lib/toast';

import type { Workspace } from '../useWorkspace';
import { card } from '../work-style';
import { WorkButton } from '../WorkButton';
import { MAX_PAGES, sizeText } from '../workspace';
import { CameraSheet } from './CameraSheet';
import { Page, pageStyles } from './uploads';

const PAPER_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
const isPdf = (f: LocalFile) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

export function ScannerPane({ s }: { s: Workspace }) {
  const [camera, setCamera] = useState(false);
  const pages = s.work.uploads.filter((u) => u.kind === 'scan');
  const papers = s.work.uploads.filter((u) => u.kind === 'file' && u.content_type === 'application/pdf');
  const busy = s.busy === 'upload';

  const choose = async () => {
    try {
      const files = await pickFiles(true, PAPER_TYPES);
      const photos = files.filter((f) => !isPdf(f));
      const documents = files.filter(isPdf);
      if (pages.length + photos.length > MAX_PAGES) {
        toast(`You can add up to ${MAX_PAGES} pages. Upload more than that as one PDF.`);
        return;
      }
      if (photos.length > 0 && !(await s.add('scan', photos))) return;
      if (documents.length > 0) await s.add('file', documents);
    } catch {
      toast('Could not open your files. Please try again.');
    }
  };

  return (
    <View style={styles.pane}>
      {s.work.editable ? (
        <View style={styles.add}>
          <Icon name="scan" size={30} color={Maple.blue} strokeWidth={1.6} />
          <Text style={card.name}>Add your written work</Text>
          <Text style={[card.text, styles.centre]}>Photograph each page in good light, or upload photos (JPG or PNG) or a PDF. {`Up to ${MAX_PAGES} pages; each file can be up to 15 MB.`}</Text>
          <View style={styles.buttons}>
            <WorkButton label="Take a picture" icon="camera" disabled={busy || pages.length >= MAX_PAGES} onPress={() => setCamera(true)} />
            <WorkButton label="Upload" icon="uploadTray" look="quiet" busy={busy} onPress={() => void choose()} says="Upload photos or a PDF" />
          </View>
        </View>
      ) : null}
      {pages.length > 0 ? (
        <View style={pageStyles.pages}>
          {pages.map((u, i) => (
            <Page key={u.id} upload={u} number={i + 1} s={s} {...(s.work.editable ? { onRemove: () => void s.remove(u.id) } : {})} />
          ))}
        </View>
      ) : (
        <Text style={card.quiet}>{s.work.editable ? 'No pages yet.' : 'You didn’t add any pages.'}</Text>
      )}
      {papers.map((u) => (
        <View key={u.id} style={[card.row, card.line, styles.paper]}>
          <Icon name="doc" size={20} color={Maple.navy} />
          <View style={card.grow}>
            <Text style={card.text}>{u.filename}</Text>
            <Text style={card.quiet}>{sizeText(u.size_bytes)}</Text>
          </View>
          <WorkButton label="Open" icon="eye" look="small" onPress={() => void s.open({ path: u.path, name: u.filename })} says={`Open ${u.filename}`} />
          {s.work.editable ? <WorkButton label="Remove" icon="trash" look="small" onPress={() => void s.remove(u.id)} says={`Remove ${u.filename}`} /> : null}
        </View>
      ))}
      <CameraSheet visible={camera} pages={pages.length} onPage={(page) => s.add('scan', [page])} onClose={() => setCamera(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { gap: Space.md, padding: Space.sm },
  add: { alignItems: 'center', gap: Space.xs, padding: Space.lg, borderRadius: Radii.control, borderWidth: 1, borderStyle: 'dashed', borderColor: Maple.borderStrong, backgroundColor: Maple.subtle },
  centre: { textAlign: 'center', maxWidth: 440 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Space.sm, marginTop: Space.xs },
  paper: { paddingTop: Space.sm },
});
