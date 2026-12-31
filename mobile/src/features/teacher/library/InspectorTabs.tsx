/** What the chosen file's three tabs show: its details, who has it, and its versions. */
import { Pressable, Text, View } from 'react-native';

import { Image } from '@/components/picture';
import { toast } from '@/lib/toast';

import type { LibraryPicture, LibrarySelectedFile } from './library-data';
import type { TeacherLibraryLive } from './TeacherLibraryViews';
import type { s as deskS } from './TeacherLibraryViews.styles';

type Styles = typeof deskS;

interface TabProps {
  readonly s: Styles;
  readonly file: LibrarySelectedFile;
  readonly live?: TeacherLibraryLive;
}

/** One face in a row of faces: a photo, or the person's initials where they have none. */
export function StackFace({ face, first, s }: { face: LibraryPicture; first: boolean; s: Styles }) {
  if (face && typeof face === 'object' && 'initials' in face) {
    return (
      <View style={[s.stackAvatar, s.stackInitials, !first && s.stackOverlap]}>
        <Text style={s.stackInitialsText}>{face.initials}</Text>
      </View>
    );
  }
  return <Image decorative source={face} style={[s.stackAvatar, !first && s.stackOverlap]} contentFit="cover" />;
}

function Row({ s, name, value }: { s: Styles; name: string; value: string }) {
  return (
    <View style={s.metaRow}>
      <Text style={s.metaKey}>{name}</Text>
      <Text style={s.metaVal}>{value}</Text>
    </View>
  );
}

/** A small outlined button at the end of a row, as Manage is drawn. */
function SmallButton({ s, label, says, onPress }: { s: Styles; label: string; says?: string; onPress: () => void }) {
  return (
    <Pressable style={s.manageSmallBtn} onPress={onPress} accessibilityRole="button" accessibilityLabel={says ?? label}>
      <Text style={s.manageSmallText}>{label}</Text>
    </Pressable>
  );
}

function SharedWith({ s, file, live }: TabProps) {
  return (
    <View style={s.metaRow}>
      <Text style={s.metaKey}>Shared with</Text>
      <View style={s.sharedWithRight}>
        <View style={s.avatarStackRow}>
          {file.sharedFaces.map((f, i) => (
            <StackFace key={i} face={f} first={i === 0} s={s} />
          ))}
          {file.sharedExtra ? (
            <View style={s.extraCountCircle}>
              <Text style={s.extraCountText}>{file.sharedExtra}</Text>
            </View>
          ) : null}
        </View>
        <SmallButton s={s} label="Manage" onPress={() => (live ? live.share() : toast('Managing co-teacher permissions.'))} />
      </View>
    </View>
  );
}

export function DetailsTab({ s, file, live }: TabProps) {
  return (
    <View style={s.metaTable}>
      <Row s={s} name="Type" value={file.type} />
      <Row s={s} name="Subject" value={file.subject} />
      <Row s={s} name="Level" value={file.level} />
      <View style={s.metaRow}>
        <Text style={s.metaKey}>Tags</Text>
        <View style={s.tagsWrap}>
          {file.tags.map((tag) => (
            <View key={tag} style={s.tagPill}>
              <Text style={s.tagPillText}>{tag}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={[s.metaRow, { alignItems: 'flex-start' }]}>
        <Text style={s.metaKey}>Description</Text>
        <Text style={[s.metaVal, { flex: 1, lineHeight: 13 }]}>{file.description}</Text>
      </View>
      <SharedWith s={s} file={file} live={live} />
    </View>
  );
}

export function ShareTab({ s, file, live }: TabProps) {
  return (
    <View style={s.metaTable}>
      <SharedWith s={s} file={file} live={live} />
      <Text style={s.tabNote}>Colleagues you share with can open and download it. To give it to a class, attach it to an assignment.</Text>
      <View style={s.metaRow}>
        <Text style={[s.metaVal, { flex: 1 }]}>As a class’s reading, or for the whole school</Text>
        <SmallButton s={s} label="Library review" onPress={() => (live ? live.libraryReview() : toast('Library review'))} />
      </View>
    </View>
  );
}

export function VersionsTab({ s, file, live }: TabProps) {
  return (
    <View style={s.metaTable}>
      {(file.versions ?? []).map((v) => (
        <View key={v.version} style={s.versionRow}>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={s.metaVal}>{v.badge ? `Version ${v.version} · ${v.badge}` : `Version ${v.version}`}</Text>
            <Text style={s.tabNote}>{v.line}</Text>
            {v.changed ? <Text style={s.tabNote}>{v.changed}</Text> : null}
          </View>
          <SmallButton s={s} label="Open" says={`Open version ${v.version}`} onPress={() => (live ? live.openVersion(v.version) : toast(`Opened version ${v.version}`))} />
        </View>
      ))}
      {file.canManage && !file.archived ? (
        <View style={{ alignItems: 'flex-start' }}>
          <SmallButton s={s} label="Add a new version" onPress={() => (live ? live.addVersion() : toast('Add a new version'))} />
        </View>
      ) : null}
    </View>
  );
}
