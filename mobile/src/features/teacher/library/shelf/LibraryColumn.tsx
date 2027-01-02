/** The left column of a teacher's library, in the Library's own rows: where the files are kept, their type, and the storage used. */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FilterGroup, FilterRow } from '@/components/ui/filter-column';
import { Maple, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import type { LibraryCategoryTile, TeacherLibrary } from '../library-data';

const SECTION_ICONS: readonly IconName[] = ['folder', 'share', 'school', 'people', 'library', 'heart'];

interface LibraryColumnProps {
  lib: TeacherLibrary;
  types: readonly LibraryCategoryTile[];
  /** The chosen section, and the chosen type of file ("all" for every type). */
  section: string;
  onSection: (id: string) => void;
  type: string;
  onType: (id: string) => void;
  onStorage: () => void;
  /** The search, first in the column on a laptop; a phone has it above the files. */
  search?: ReactNode;
}

export function LibraryColumn({ lib, types, section, onSection, type, onType, onStorage, search }: LibraryColumnProps) {
  // The other places count folders, which would read as files beside the types' counts.
  const favorites = lib.leftFolders.at(-1)?.id;
  return (
    <View style={st.column}>
      {search}
      <FilterGroup title="My library">
        {lib.leftFolders.map((f, i) => (
          <FilterRow key={f.id} label={f.title} icon={SECTION_ICONS[i]} count={f.id === favorites ? f.count : undefined} on={f.id === section} onPress={() => onSection(f.id)} />
        ))}
      </FilterGroup>
      <FilterGroup title="Type">
        {types.map((c) => (
          <FilterRow key={c.id} label={c.title} icon={c.icon} count={c.count} on={c.id === type} onPress={() => onType(c.id)} />
        ))}
      </FilterGroup>
      <FilterGroup title="Storage">
        <View style={st.storage}>
          <View style={st.track}>
            <View style={[st.fill, { width: `${lib.storagePct}%` }]} />
          </View>
          <Text style={st.used}>{lib.storageUsed}</Text>
          <Pressable onPress={onStorage} accessibilityRole="button" hitSlop={6}>
            <Text style={st.more}>Upgrade Storage</Text>
          </Pressable>
        </View>
      </FilterGroup>
    </View>
  );
}

const st = StyleSheet.create({
  column: { gap: Space.md },
  storage: { gap: Space.xs, paddingHorizontal: Space.xs, paddingTop: 4 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: Maple.blueSelected },
  fill: { height: 6, borderRadius: 3, backgroundColor: Maple.blue },
  used: { ...TypeScale.meta, color: Maple.secondary },
  more: { ...TypeScale.meta, fontWeight: '600', color: Maple.blue, textDecorationLine: 'underline' },
});
