/** One file in a teacher's library, in the Library's own card: its front on the left, what it is, Open and a heart. */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { CardLayout } from '@/features/learner/library/explore/ResourceCard';
import { shortLevel } from '@/lib/library/explore';

import type { LibraryFileCard } from '../library-data';
import { FileCover } from './FileCover';
import { kindLine, plainTitle } from './shelf-data';

// The Library's card: the cover's share of its width, its least and most width, and its height to width.
const COVER_SHARE = 0.36;
const COVER_MIN = 96;
const COVER_MAX = 150;
const COVER_LIST = 104;
const COVER_ASPECT = 1.45;

interface FileCardProps {
  file: LibraryFileCard;
  width: number;
  layout: CardLayout;
  onDetails: () => void;
  onOpen: () => void;
  /** None for a file in the trash. */
  onFavorite?: () => void;
}

export function FileCard({ file, width, layout, onDetails, onOpen, onFavorite }: FileCardProps) {
  const cover = layout === 'list' ? COVER_LIST : Math.max(COVER_MIN, Math.min(COVER_MAX, Math.round(width * COVER_SHARE)));
  const title = plainTitle(file.title);
  const where = [file.subject, file.level ? shortLevel(file.level) : ''].filter(Boolean).join(' · ');
  const kept = file.favorite === true;
  return (
    <View style={[st.card, { width }]}>
      <Pressable onPress={onDetails} style={st.cover} accessible={false} focusable={false} aria-hidden>
        <FileCover file={file} width={cover} height={Math.round(cover * COVER_ASPECT)} />
      </Pressable>
      <View style={st.side}>
        <Pressable onPress={onDetails} style={({ hovered }: { hovered?: boolean }) => [st.info, hovered && st.hover]} accessibilityRole="button" accessibilityHint="Shows its details, sharing and versions">
          <Text style={st.title} numberOfLines={3}>
            {title}
          </Text>
          {where ? (
            <Text style={st.subject} numberOfLines={1}>
              {where}
            </Text>
          ) : null}
          <Text style={st.meta} numberOfLines={1}>
            {kindLine(file)}
          </Text>
          <Text style={st.meta} numberOfLines={1}>
            {file.date}
          </Text>
        </Pressable>
        <View style={st.actions}>
          <Pressable onPress={onOpen} style={({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [st.open, (hovered || pressed) && st.hover]} accessibilityRole="button" accessibilityLabel={`Open ${title}`}>
            <Text style={st.openText}>Open</Text>
          </Pressable>
          {onFavorite ? (
            <Pressable onPress={onFavorite} style={[st.heart, kept && st.heartOn]} accessibilityRole="button" accessibilityLabel={kept ? `Remove ${title} from Favorites` : `Add ${title} to Favorites`} accessibilityState={{ selected: kept }}>
              <Icon name={kept ? 'heartFill' : 'heart'} size={18} color={Maple.navy} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: { flexDirection: 'row', gap: Space.md, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cover: { alignSelf: 'flex-start' },
  side: { flex: 1, minWidth: 0, justifyContent: 'space-between', gap: Space.sm },
  info: { gap: 6, borderRadius: Radii.control },
  hover: { opacity: 0.88 },
  title: { ...TypeScale.cardTitle, fontSize: 17, lineHeight: 23, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  subject: { ...TypeScale.meta, fontWeight: '600', color: Maple.blue },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  open: { minWidth: 96, height: ControlHeight.standard, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Space.lg, borderRadius: Radii.control, backgroundColor: Maple.navy },
  openText: { ...TypeScale.button, color: Maple.white },
  heart: { width: ControlHeight.standard, height: ControlHeight.standard, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  heartOn: { borderColor: Maple.blueSelected, backgroundColor: Maple.blueSelected },
});
