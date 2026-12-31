/**
 * A library item from the API that isn't read page by page in the reader (a link or a video, or a book
 * still opening): its head with Mark as Completed, where it opens and the button that opens it, what it
 * is about, and other items in its subject. Maple keeps no figures, saved books or offline copies for
 * items, so those stay out.
 */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { iconArt } from '@/components/picture';
import { Button, Tap } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { Radius, Type } from '@/constants/theme';

import { BookHead } from './BookHead';
import { lastOpenedLabel, type LiveBook } from './live-book';

/** The head: cover (or the item's icon), who uploaded it, the learner's progress, and Mark as Completed. */
export function LiveBookTop({ b, onComplete, saving, phone = false }: { b: LiveBook; onComplete: () => void; saving: boolean; phone?: boolean }) {
  return (
    <BookHead
      cover={b.cover ?? iconArt(b.icon, 'blue')}
      title={b.title}
      level=""
      sub={b.sub}
      byline={b.uploader ? <Text style={[Type.caption, styles.byline]}>{`Uploaded by ${b.uploader}`}</Text> : null}
      format={b.format}
      progress={b.percent}
      note={lastOpenedLabel(b.lastOpened, new Date())}
      phone={phone}
      actions={b.keepsProgress ? <Button label={b.completed ? 'Completed' : 'Mark as Completed'} icon="check" onPress={onComplete} disabled={b.completed || saving} block={phone} /> : null}
    />
  );
}

/** Back to the Digital Library. */
export function BackToLibrary() {
  return (
    <Tap style={styles.back} onPress={() => router.push('/learn/library')} label="Back to Library" role="link" hoverStyle={styles.hover}>
      <Icon name="chevronLeft" size={15} color={Maple.blueHover} />
      <Text style={[Type.small, styles.backText]}>Back to Library</Text>
    </Tap>
  );
}

/** Where the item opens: its format and title, where it opens, and the button. */
export function LiveOpen({ b, onOpen, phone = false }: { b: LiveBook; onOpen: () => void; phone?: boolean }) {
  return (
    <View style={[styles.page, phone && styles.pagePhone]}>
      <View style={styles.tag}>
        <Text style={[Type.bodyStrong, styles.tagText]}>{b.format}</Text>
      </View>
      <Text style={[Type.title, styles.title]} accessibilityRole="header">
        {b.title}
      </Text>
      <View style={styles.rule} />
      {b.href ? (
        <>
          {b.opensAt ? <Text style={[Type.body, styles.ink]}>{b.opensAt}</Text> : null}
          <View style={styles.start}>
            <Button label={b.open} icon={b.icon} onPress={onOpen} />
          </View>
        </>
      ) : (
        <Text style={[Type.body, styles.ink]}>This item has no file or link yet. Ask the teacher who shared it.</Text>
      )}
    </View>
  );
}

/** Whether the item has anything for the side panel. */
export const hasLiveSide = (b: LiveBook) => Boolean(b.about) || b.related.length > 0;

/** What the item is about, and other items in its subject. */
export function LiveSide({ b }: { b: LiveBook }) {
  return (
    <View style={styles.panel}>
      {b.about ? (
        <View style={[styles.box, styles.about]}>
          <Icon name="info" size={22} color={Maple.blue} />
          <View style={styles.flex}>
            <Text style={[Type.heading, styles.heading]}>About This Book</Text>
            <Text style={[Type.small, styles.ink]}>{b.about}</Text>
          </View>
        </View>
      ) : null}
      {b.related.length ? (
        <View style={styles.box}>
          <View style={styles.inline}>
            <Icon name="layers" size={20} color={Maple.blue} />
            <Text style={[Type.heading, styles.heading]}>Related Resources</Text>
          </View>
          {b.related.map((res) => (
            <Tap key={res.id} style={styles.row} hoverStyle={styles.hover} onPress={() => router.push({ pathname: '/learn/library/[id]', params: { id: res.id } })} role="link" label={`${res.title}, ${res.meta}`}>
              <View style={styles.thumb}>
                <Icon name="doc" size={24} color={Maple.blue} />
              </View>
              <View style={styles.flex}>
                <Text style={[Type.small, styles.rowTitle]}>{res.title}</Text>
                <Text style={[Type.caption, styles.muted]}>{res.meta}</Text>
              </View>
            </Tap>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hover: { backgroundColor: Maple.blueSoft },
  ink: { color: Maple.navy },
  muted: { color: Maple.body },
  byline: { marginBottom: 8, color: Maple.body },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: Radius.control, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  backText: { fontWeight: '600', color: Maple.blueHover },
  page: { gap: 14, padding: 22, borderRadius: Radius.md, backgroundColor: Maple.surface, borderWidth: 1, borderColor: Maple.blueSelected },
  pagePhone: { padding: 16 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 5, borderRadius: Radius.control, backgroundColor: Palette.green200e },
  tagText: { color: Palette.green950c },
  title: { color: Maple.blueHover },
  rule: { width: 56, height: 4, marginTop: -4, borderRadius: Radius.pill, backgroundColor: Maple.successText },
  start: { alignSelf: 'flex-start' },
  panel: { gap: 12 },
  box: { gap: 8, padding: 12, borderRadius: Radius.md, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  about: { flexDirection: 'row', gap: 12 },
  heading: { color: Maple.blueHover },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: Radius.control, borderWidth: 1, borderColor: Maple.blueSelected },
  rowTitle: { fontWeight: '700', color: Maple.blueHover },
  thumb: { width: 76, height: 48, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
});
