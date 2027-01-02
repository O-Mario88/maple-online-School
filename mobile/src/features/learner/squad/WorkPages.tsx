/** Pages of a learner's working in a squad's chat: photographs drawn in the message, PDFs by name. Each opens in Maple. */
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { openWorkFile } from '@/features/files/open-file';
import { drawablePath } from '@/features/learner/exams/apply/documentFiles';
import { toast } from '@/lib/toast';

import type { SquadPage } from './useSquad';

const notOpened = () => toast('Could not open that page. Please try again.');

function Photo({ page, number, by, alone, onOpen }: { page: SquadPage; number: number; by: string; alone: boolean; onOpen: () => void }) {
  // What an address holds never changes, and a phone keeps pictures by name.
  const { data, isError, refetch } = useQuery({ queryKey: ['squad-page', page.path], staleTime: Infinity, queryFn: () => drawablePath(page.path, `squad-${page.path.replace(/[^a-z0-9]+/gi, '-')}.jpg`) });
  const says = `Page ${number} of ${by}’s working`;
  return (
    <Pressable style={[styles.photo, alone && styles.alone]} onPress={() => (isError ? void refetch() : onOpen())} accessibilityRole="button" accessibilityLabel={isError ? `${says} did not load. Try again` : `Open ${says.toLowerCase()}`}>
      {data ? <Image source={{ uri: data }} style={StyleSheet.absoluteFill} contentFit="cover" decorative /> : null}
      {!data && !isError ? <ActivityIndicator color={Maple.blue} /> : null}
      {isError ? <Text style={styles.small}>Tap to load</Text> : null}
    </Pressable>
  );
}

export function WorkPages({ pages, by }: { pages: readonly SquadPage[]; by: string }) {
  if (pages.length === 0) return null;
  const open = (page: SquadPage) => void openWorkFile(page, { among: pages, about: `${by}’s working` }).catch(notOpened);
  return (
    <View style={styles.pages}>
      {pages.map((page, i) =>
        page.image ? (
          <Photo key={page.path} page={page} number={i + 1} by={by} alone={pages.length === 1} onOpen={() => open(page)} />
        ) : (
          <Pressable key={page.path} style={styles.paper} onPress={() => open(page)} accessibilityRole="button" accessibilityLabel={`Open ${page.name}`}>
            <Icon name="doc" size={18} color={Maple.errorText} />
            <Text style={styles.name} numberOfLines={1}>
              {page.name}
            </Text>
          </Pressable>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pages: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  photo: { width: 104, height: 136, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle, overflow: 'hidden' },
  alone: { width: 168, height: 220 },
  small: { ...TypeScale.meta, color: Maple.body },
  paper: { maxWidth: '100%', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  name: { ...TypeScale.label, flexShrink: 1, color: Maple.navy },
});
