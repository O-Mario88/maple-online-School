/**
 * The front of a file in a teacher's library, as the Library's books have their covers: a PDF's own first page, the
 * picture itself, a still of the video with its length, and for a file with no picture (Word, PowerPoint, Excel) a
 * drawn cover carrying its title, marked as a teacher's file and not one of Maple's books.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Maple, TypeScale } from '@/constants/maple';
import { BookCover } from '@/features/learner/library/cover/BookCover';

import type { LibraryFileCard, LibraryPhoto } from '../library-data';
import { KIND_WORDS, plainTitle } from './shelf-data';

/** Narrower than this a cover is a thumbnail, with no room for a mark on it. */
const MARKED_FROM = 72;
/** A page or picture at least this wide for its height (a slide, a diagram) is shown whole instead of filling the cover. */
const SHOWN_WHOLE_FROM = 0.9;

interface FileCoverProps {
  file: Pick<LibraryFileCard, 'id' | 'title' | 'kind' | 'videoThumb' | 'videoDuration' | 'subject' | 'level'>;
  width: number;
  height: number;
}

export function FileCover({ file, width, height }: FileCoverProps) {
  const [broken, setBroken] = useState<LibraryPhoto>();
  const [whole, setWhole] = useState(false);
  const picture = file.videoThumb !== undefined && file.videoThumb !== broken ? file.videoThumb : undefined;
  if (!picture) {
    return <BookCover b={{ id: file.id, title: plainTitle(file.title), subject: file.subject ?? '', level: file.level ?? '', type: 'Teacher Guides' }} width={width} height={height} imprint={{ head: KIND_WORDS[file.kind].toUpperCase(), foot: 'TEACHER’S FILE' }} />;
  }
  const marked = file.kind === 'mp4' && width >= MARKED_FROM;
  return (
    <View style={[st.box, whole && st.ground, { width, height }]} aria-hidden accessible={false} importantForAccessibility="no-hide-descendants">
      <Image decorative source={picture} style={StyleSheet.absoluteFill} contentFit={whole ? 'contain' : 'cover'} contentPosition={file.kind === 'pdf' && !whole ? 'top' : 'center'} onLoad={(e) => setWhole(file.kind !== 'mp4' && e.source.width >= e.source.height * SHOWN_WHOLE_FROM)} onError={() => setBroken(file.videoThumb)} />
      {marked ? (
        <View style={st.play}>
          <Icon name="playFill" size={16} color={Maple.white} />
        </View>
      ) : null}
      {marked && file.videoDuration ? (
        <View style={st.length}>
          <Text style={st.lengthText}>{file.videoDuration}</Text>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  box: { overflow: 'hidden', borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center' },
  ground: { backgroundColor: Maple.blueSelected },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.navy },
  length: { position: 'absolute', right: 6, bottom: 6, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: Maple.navy },
  lengthText: { ...TypeScale.meta, fontSize: 12, lineHeight: 16, fontWeight: '600', color: Maple.white },
});
