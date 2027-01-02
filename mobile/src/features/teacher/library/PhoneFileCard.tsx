import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Maple } from '@/constants/maple';
import { HIDDEN } from '@/lib/hidden';

import type { LibraryFileCard, LibraryFileKind } from './library-data';

/** What a file is, in one word and one colour. */
const MARKS: Record<LibraryFileKind, { word: string; ink: string; tint: string }> = {
  pdf: { word: 'PDF', ink: Maple.errorText, tint: Maple.errorSoft },
  docx: { word: 'DOC', ink: Maple.blue, tint: Maple.blueSoft },
  pptx: { word: 'PPT', ink: Maple.warningText, tint: Maple.warningSoft },
  xlsx: { word: 'XLS', ink: Maple.successText, tint: Maple.successSoft },
  png: { word: 'IMG', ink: Maple.successText, tint: Maple.successSoft },
  mp4: { word: 'Video', ink: Maple.blue, tint: Maple.blueSoft },
};

/** Half the row; an empty one keeps a last odd file from stretching across it. */
export const PHONE_FILE_HALF = { flexGrow: 1, flexBasis: '45%', minWidth: 0 } as const;

/** The size alone: what kind of file it is stands on the card already. */
const sizeOf = (meta: string) => meta.split(' • ').pop() ?? meta;

/** A file in a teacher's library on a phone: one clear mark of what it is, or its own picture, then its name across the card. */
export function PhoneFileCard({ file, onPress }: { file: LibraryFileCard; onPress: () => void }) {
  const mark = MARKS[file.kind];
  const [broken, setBroken] = useState<LibraryFileCard['videoThumb']>();
  const picture = file.kind === 'png' || file.kind === 'mp4' ? file.videoThumb : undefined;
  const showsPicture = picture !== undefined && picture !== broken;
  return (
    <Pressable accessibilityRole="button" style={[PHONE_FILE_HALF, st.card]} onPress={onPress}>
      <View style={[st.top, { backgroundColor: mark.tint }]}>
        {showsPicture ? (
          <Image decorative source={picture} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setBroken(picture)} />
        ) : (
          <View style={st.mark}>
            <Icon name={file.kind === 'mp4' ? 'play' : 'doc'} size={22} color={mark.ink} />
            <Text style={[st.word, { color: mark.ink }]}>{mark.word}</Text>
          </View>
        )}
        {file.videoDuration ? (
          <View style={st.length}>
            <Text style={st.lengthText}>{file.videoDuration}</Text>
          </View>
        ) : null}
        <View {...HIDDEN} style={st.more}>
          <Icon name="more" size={18} color={Maple.navy} />
        </View>
      </View>
      <View style={st.body}>
        <Text style={st.name}>{file.title.replace('\n', ' ')}</Text>
        <Text style={st.line}>{`${sizeOf(file.meta)} · ${file.date}`}</Text>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  card: { borderRadius: 10, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, overflow: 'hidden' },
  top: { height: 76, alignItems: 'center', justifyContent: 'center' },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  word: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  more: { position: 'absolute', top: 6, right: 8, width: 34, height: 18, borderRadius: 9, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center' },
  length: { position: 'absolute', right: 8, bottom: 6, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: Maple.navy },
  lengthText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: Maple.surface },
  body: { padding: 11, gap: 4 },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: Maple.navy },
  line: { fontSize: 13, lineHeight: 18, color: Maple.body },
});
