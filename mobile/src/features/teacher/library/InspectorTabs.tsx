/** What the chosen file's three tabs show: its details, who has it, and its versions. */
import { StyleSheet, Text, View } from 'react-native';

import { Image } from '@/components/picture';
import { Badge, Button } from '@/components/ui';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { toast } from '@/lib/toast';

import type { TeacherLibraryLive } from './library-actions';
import type { LibraryPicture, LibrarySelectedFile } from './library-data';

interface TabProps {
  readonly file: LibrarySelectedFile;
  readonly live?: TeacherLibraryLive;
}

const FACE = 28;

/** The people who have something, as overlapping faces: a photo each, or initials where they have none. */
export function Faces({ faces, more }: { faces: readonly LibraryPicture[]; more?: string }) {
  return (
    <View style={st.faces}>
      {faces.map((face, i) =>
        face && typeof face === 'object' && 'initials' in face ? (
          <View key={i} style={[st.face, st.initials, i > 0 && st.over]}>
            <Text style={st.initialsText}>{face.initials}</Text>
          </View>
        ) : (
          <Image key={i} decorative source={face} style={[st.face, i > 0 && st.over]} contentFit="cover" />
        ),
      )}
      {more ? <Text style={st.more}>{more}</Text> : null}
    </View>
  );
}

function Row({ name, value }: { name: string; value: string }) {
  if (!value) return null;
  return (
    <View style={st.row}>
      <Text style={st.name}>{name}</Text>
      <Text style={st.value}>{value}</Text>
    </View>
  );
}

function SharedWith({ file, live }: TabProps) {
  return (
    <View style={st.row}>
      <Text style={st.name}>Shared with</Text>
      <View style={st.shared}>
        {/* Its owner comes first in the list, so one face is nobody else. */}
        {file.canManage && file.sharedFaces.length < 2 ? <Text style={st.value}>Only you</Text> : <Faces faces={file.sharedFaces} more={file.sharedExtra} />}
        <Button label="Manage" size="compact" variant="secondary" onPress={() => (live ? live.share() : toast('Managing co-teacher permissions.'))} />
      </View>
    </View>
  );
}

export function DetailsTab({ file, live }: TabProps) {
  return (
    <View style={st.table}>
      <Row name="Type" value={file.type} />
      <Row name="Subject" value={file.subject} />
      <Row name="Level" value={file.level} />
      {file.tags.length > 0 ? (
        <View style={st.row}>
          <Text style={st.name}>Tags</Text>
          <View style={st.tags}>
            {file.tags.map((tag) => (
              <Badge key={tag} label={tag} tone="neutral" />
            ))}
          </View>
        </View>
      ) : null}
      <Row name="Description" value={file.description} />
      <SharedWith file={file} live={live} />
    </View>
  );
}

export function ShareTab({ file, live }: TabProps) {
  return (
    <View style={st.table}>
      <SharedWith file={file} live={live} />
      <Text style={st.note}>Colleagues you share with can open and download it. To give it to a class, attach it to an assignment.</Text>
      <View style={st.row}>
        <Text style={st.value}>As a class’s reading, or for the whole school</Text>
        <Button label="Library review" size="compact" variant="secondary" onPress={() => (live ? live.libraryReview() : toast('Library review'))} />
      </View>
    </View>
  );
}

export function VersionsTab({ file, live }: TabProps) {
  return (
    <View style={st.table}>
      {(file.versions ?? []).map((v) => (
        <View key={v.version} style={st.row}>
          <View style={st.version}>
            <Text style={st.value}>{v.badge ? `Version ${v.version} · ${v.badge}` : `Version ${v.version}`}</Text>
            <Text style={st.note}>{v.line}</Text>
            {v.changed ? <Text style={st.note}>{v.changed}</Text> : null}
          </View>
          <Button label="Open" accessibilityLabel={`Open version ${v.version}`} size="compact" variant="secondary" onPress={() => (live ? live.openVersion(v.version) : toast(`Opened version ${v.version}`))} />
        </View>
      ))}
      {file.canManage && !file.archived ? (
        <View style={st.start}>
          <Button label="Add a new version" size="compact" variant="secondary" onPress={() => (live ? live.addVersion() : toast('Add a new version'))} />
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  table: { gap: Space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  name: { ...TypeScale.meta, width: 92, color: Maple.secondary },
  value: { ...TypeScale.bodySecondary, flex: 1, color: Maple.navy },
  note: { ...TypeScale.meta, color: Maple.secondary },
  tags: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  shared: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  version: { flex: 1, gap: 2 },
  start: { alignItems: 'flex-start' },
  faces: { flexDirection: 'row', alignItems: 'center' },
  face: { width: FACE, height: FACE, borderRadius: FACE / 2, borderWidth: 2, borderColor: Maple.surface, backgroundColor: Maple.blueSelected },
  over: { marginLeft: -8 },
  initials: { alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontSize: 10, lineHeight: 12, fontWeight: '700', color: Maple.navy },
  more: { ...TypeScale.meta, marginLeft: 6, color: Maple.secondary },
});
