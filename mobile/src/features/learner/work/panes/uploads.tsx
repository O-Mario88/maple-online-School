/** Pictures and files already in the work, as the panes and the Submit review show them. */
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';

import type { Workspace } from '../useWorkspace';
import { card } from '../work-style';
import type { WorkUpload } from '../workspace';

/** Where this device can draw an upload from. What an upload holds never changes under its number. */
export function useUploadAddress(s: Workspace, upload: WorkUpload) {
  return useQuery({ queryKey: ['learner', 'assignment-upload', s.work.ref, upload.id, upload.path], staleTime: Infinity, queryFn: () => s.address(upload) });
}

export function Page({ upload, number, s, large = false, onRemove }: { upload: WorkUpload; number: number; s: Workspace; large?: boolean; onRemove?: () => void }) {
  const { data, isError, refetch } = useUploadAddress(s, upload);
  return (
    <View style={[styles.page, large && styles.pageLarge]}>
      <Pressable style={styles.paper} onPress={() => (isError ? void refetch() : void s.open({ path: upload.path, name: `Page ${number}.jpg` }))} accessibilityRole="button" accessibilityLabel={isError ? `Page ${number} did not load. Try again` : `Open page ${number}`}>
        {data ? <Image source={{ uri: data }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={`Page ${number} of your written work`} /> : null}
        {!data && !isError ? <ActivityIndicator color={Maple.blue} /> : null}
        {isError ? <Text style={card.quiet}>Tap to load</Text> : null}
      </Pressable>
      <View style={styles.under}>
        <Text style={styles.number}>{`Page ${number}`}</Text>
        {onRemove ? (
          <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove page ${number}`} hitSlop={10}>
            <Icon name="trash" size={16} color={Maple.errorText} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export const pageStyles = StyleSheet.create({ pages: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm } });

const styles = StyleSheet.create({
  page: { width: 150, gap: Space.xxs },
  pageLarge: { width: '48%' },
  paper: { width: '100%', aspectRatio: 0.73, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle, overflow: 'hidden' },
  under: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  number: { ...TypeScale.meta, color: Maple.body },
});
