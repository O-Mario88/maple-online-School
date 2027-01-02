/** The rows above and below the files in a teacher's library: the popular files, the folders, and the co-teaching collections. */
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { SectionHead } from '@/features/learner/library/explore/ContinueReading';
import { gridColumns } from '@/lib/library/explore';

import { Faces } from '../InspectorTabs';
import type { CoTeachingCollectionCard, LibraryFileCard, LibraryFolderCard } from '../library-data';
import { FileCover } from './FileCover';
import { kindLine, plainTitle } from './shelf-data';

const GAP = 16;
const PHONE_CARD = 292;
const THUMB = { width: 52, height: 72 } as const;
const FOLDER_MIN = 220;
const COLLECTION_MIN = 290;
const MOST = 4;

const columnWidth = (width: number, min: number) => {
  const cols = gridColumns(width, min, GAP, MOST);
  return Math.floor((width - GAP * (cols - 1)) / cols);
};

export function PopularFiles({ files, width, wide, onDetails, onDownload }: { files: readonly LibraryFileCard[]; width: number; wide: boolean; onDetails: (f: LibraryFileCard) => void; onDownload: (f: LibraryFileCard) => void }) {
  if (files.length === 0) return null;
  const card = wide ? columnWidth(width, 300) : Math.min(PHONE_CARD, width - 24);
  const cards = files.slice(0, MOST).map((f) => (
    <View key={f.id} style={[st.popular, { width: card }]}>
      <Pressable onPress={() => onDetails(f)} style={st.popularBody} accessibilityRole="button">
        <FileCover file={f} width={THUMB.width} height={THUMB.height} />
        <View style={st.words}>
          <Text style={st.cardTitle} numberOfLines={2}>
            {plainTitle(f.title)}
          </Text>
          <Text style={st.meta} numberOfLines={1}>
            {kindLine(f)}
          </Text>
        </View>
      </Pressable>
      <Pressable onPress={() => onDownload(f)} style={st.download} accessibilityRole="button" accessibilityLabel={`Download ${plainTitle(f.title)}`}>
        <Icon name="download" size={18} color={Maple.navy} />
      </Pressable>
    </View>
  ));
  return (
    <View style={st.section}>
      <SectionHead title="Popular resources" />
      {wide ? (
        <View style={st.row}>{cards}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.row}>
          {cards}
        </ScrollView>
      )}
    </View>
  );
}

export function Folders({ folders, width, onOpen }: { folders: readonly LibraryFolderCard[]; width: number; onOpen: (f: LibraryFolderCard) => void }) {
  if (folders.length === 0) return null;
  const card = Math.max(0, columnWidth(width, Math.min(FOLDER_MIN, (width - GAP) / 2)));
  return (
    <View style={st.wrap}>
      {folders.map((f) => (
        <Pressable key={f.id} onPress={() => onOpen(f)} style={({ hovered }: { hovered?: boolean }) => [st.folder, { width: card }, hovered && st.edge]} accessibilityRole="button">
          <Icon name="folder" size={22} color={Maple.blue} />
          <View style={st.words}>
            <Text style={st.folderName} numberOfLines={2}>
              {f.title}
            </Text>
            <Text style={st.meta}>{f.filesLabel}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

export function CoTeaching({ collections, width, onOpen, onAll, onNew }: { collections: readonly CoTeachingCollectionCard[]; width: number; onOpen: (c: CoTeachingCollectionCard) => void; onAll: () => void; onNew: () => void }) {
  const card = columnWidth(width, COLLECTION_MIN);
  return (
    <View style={st.section}>
      <SectionHead title="Co-Teaching Collections">
        <Pressable onPress={onAll} accessibilityRole="button" hitSlop={8}>
          <Text style={st.link}>View All</Text>
        </Pressable>
        <Button label="New Collection" icon="plus" variant="secondary" size="compact" onPress={onNew} />
      </SectionHead>
      {collections.length === 0 ? <Text style={st.meta}>Make a collection to keep files together with colleagues.</Text> : null}
      <View style={st.wrap}>
        {collections.map((c) => (
          <Pressable key={c.id} onPress={() => onOpen(c)} style={({ hovered }: { hovered?: boolean }) => [st.collection, { width: card }, hovered && st.edge]} accessibilityRole="button">
            <View style={[st.mark, { backgroundColor: c.color }]}>
              <Icon name={c.icon} size={20} color={Maple.white} />
            </View>
            <View style={st.words}>
              <Text style={st.cardTitle} numberOfLines={1}>
                {c.title}
              </Text>
              <Text style={st.meta} numberOfLines={1}>
                {c.stats.replace(' • ', ' · ')}
              </Text>
              <View style={st.faces}>
                <Faces faces={c.faces} more={c.extraCount} />
              </View>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const box = { borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface } as const;

const st = StyleSheet.create({
  section: { gap: 14 },
  row: { flexDirection: 'row', gap: GAP },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  words: { flex: 1, minWidth: 0, gap: 3 },
  cardTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  popular: { ...box, flexDirection: 'row', alignItems: 'center', gap: Space.xs, padding: Space.md, paddingRight: Space.xs },
  popularBody: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14 },
  download: { width: ControlHeight.standard, height: ControlHeight.touch, alignItems: 'center', justifyContent: 'center' },
  folder: { ...box, minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.md, paddingVertical: Space.sm },
  folderName: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  edge: { borderColor: Maple.blueLine },
  collection: { ...box, flexDirection: 'row', gap: Space.sm, padding: Space.md },
  mark: { width: 44, height: 44, borderRadius: Radii.control, alignItems: 'center', justifyContent: 'center' },
  faces: { marginTop: 6 },
  link: { ...TypeScale.label, fontWeight: '600', color: Maple.blue },
});
