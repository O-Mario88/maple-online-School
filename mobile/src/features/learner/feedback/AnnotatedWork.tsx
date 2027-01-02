/** The learner's pages as the teacher marked them: turn them, read them closer, full screen, or keep them as a PDF. */
import { useState } from 'react';
import { type LayoutChangeEvent, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Modal } from '@/components/ui/Modal';
import { PageEdges } from '@/components/ui/PageEdges';
import { WindowArea } from '@/components/ui/WindowArea';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { WorkButton } from '@/features/learner/work/WorkButton';
import { card } from '@/features/learner/work/work-style';
import type { IconName } from '@/lib/icons';

import { type AnnotatedPage, zoomStep, ZOOMS } from './marked';

/** The shape of the reference's page. A page of another shape is fitted inside it. */
const PAGE_RATIO = 1540 / 1156;
const FULL_SIZE = 100;

interface ViewerProps {
  readonly pages: readonly AnnotatedPage[];
  readonly at: number;
  readonly onAt: (at: number) => void;
  readonly phone: boolean;
  /** Beside the pager: full screen, or closing it. */
  readonly corner: { readonly icon: IconName; readonly says: string; readonly press: () => void };
}

function Square({ icon, says, onPress, off = false, bare = false }: { icon: IconName; says: string; onPress: () => void; off?: boolean; bare?: boolean }) {
  return (
    <Pressable style={[styles.square, bare && styles.squareBare, off && styles.off]} onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={says} accessibilityState={{ disabled: off }} hitSlop={6}>
      <Icon name={icon} size={bare ? 20 : 16} color={Maple.navy} />
    </Pressable>
  );
}

function Zoom({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.zoom}>
      <Square icon="minus" says="Smaller" off={zoom === ZOOMS[0]} onPress={() => onZoom(zoomStep(zoom, -1))} />
      <Pressable style={styles.zoomAt} onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`${zoom} percent. Choose a size`} accessibilityState={{ expanded: open }}>
        <Text style={styles.count}>{`${zoom}%`}</Text>
        <Icon name="chevronDown" size={14} color={Maple.navy} />
      </Pressable>
      <Square icon="plus" says="Larger" off={zoom === ZOOMS[ZOOMS.length - 1]} onPress={() => onZoom(zoomStep(zoom, 1))} />
      {open ? (
        <View style={styles.menu}>
          {ZOOMS.map((z) => (
            <Pressable
              key={z}
              style={[styles.menuRow, z === zoom && styles.menuOn]}
              onPress={() => {
                onZoom(z);
                setOpen(false);
              }}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: z === zoom }}>
              <Text style={styles.count}>{`${z}%`}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Thumbs({ pages, at, onAt, across }: { pages: readonly AnnotatedPage[]; at: number; onAt: (at: number) => void; across: boolean }) {
  return (
    <ScrollView horizontal={across} style={across ? styles.thumbsAcross : styles.thumbs} contentContainerStyle={[styles.thumbList, across && styles.thumbListAcross]} showsHorizontalScrollIndicator={false}>
      {pages.map((p, i) => {
        const on = i === at;
        return (
          <Pressable key={i} style={[styles.thumb, on && styles.thumbOn]} onPress={() => onAt(i)} accessibilityRole="button" accessibilityLabel={`Page ${i + 1}${p.note ? `: ${p.note}` : ''}`} accessibilityState={{ selected: on }}>
            {p.image ? <Image decorative source={p.image} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" /> : null}
            <View style={[styles.number, on && styles.numberOn]}>
              <Text style={[styles.numberText, on && styles.numberTextOn]}>{i + 1}</Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Viewer({ pages, at, onAt, phone, corner }: ViewerProps) {
  const [zoom, setZoom] = useState(FULL_SIZE);
  const [box, setBox] = useState(0);
  const page = pages[at];
  const width = (box * zoom) / FULL_SIZE;
  const said = `Page ${at + 1} of ${pages.length}${page.note ? `: ${page.note}` : ''}`;
  return (
    <View style={styles.viewer}>
      <View style={[styles.sheetRow, phone && styles.sheetRowPhone]}>
        <View style={[styles.sheet, box > 0 && { aspectRatio: undefined, height: box / PAGE_RATIO }]} onLayout={(e: LayoutChangeEvent) => setBox(e.nativeEvent.layout.width)}>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" nestedScrollEnabled contentContainerStyle={styles.scrolled}>
            <ScrollView horizontal nestedScrollEnabled contentContainerStyle={styles.scrolled}>
              {page.image && box > 0 ? <Image source={page.image} style={{ width, height: width / PAGE_RATIO }} contentFit="contain" accessibilityLabel={said} /> : null}
            </ScrollView>
          </ScrollView>
        </View>
        {pages.length > 1 ? <Thumbs pages={pages} at={at} onAt={onAt} across={phone} /> : null}
      </View>
      <View style={styles.tools}>
        <View style={styles.pager}>
          <Square icon="chevronLeft" says="Page before" off={at === 0} onPress={() => onAt(at - 1)} />
          <Text style={styles.count} accessibilityLiveRegion="polite">{`${at + 1} / ${pages.length}`}</Text>
          <Square icon="chevronRight" says="Next page" off={at === pages.length - 1} onPress={() => onAt(at + 1)} />
        </View>
        <Zoom zoom={zoom} onZoom={setZoom} />
        <Square bare icon={corner.icon} says={corner.says} onPress={corner.press} />
      </View>
    </View>
  );
}

interface AnnotatedWorkProps {
  readonly pages: readonly AnnotatedPage[];
  readonly title: string;
  readonly phone: boolean;
  readonly download: () => Promise<void>;
  /** Opens what the learner handed in, when the teacher didn't write on it. */
  readonly onHandIn: () => void;
}

export function AnnotatedWork({ pages, title, phone, download, onHandIn }: AnnotatedWorkProps) {
  const [at, setAt] = useState(0);
  const [full, setFull] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const keep = async () => {
    setSaving(true);
    setProblem('');
    await download().catch((e: unknown) => setProblem(e instanceof Error ? e.message : 'Could not download the pages.'));
    setSaving(false);
  };
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Icon name="image" size={22} color={Maple.blue} />
        <Text style={styles.title} accessibilityRole="header">
          Annotated work
        </Text>
        {pages.length > 0 ? <WorkButton label={saving ? 'Downloading' : 'Download PDF'} icon="download" look="small" busy={saving} onPress={() => void keep()} /> : null}
      </View>
      {problem ? (
        <Text style={styles.problem} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : null}
      {pages.length > 0 ? (
        <Viewer pages={pages} at={at} onAt={setAt} phone={phone} corner={{ icon: 'scanFrame', says: 'Full screen', press: () => setFull(true) }} />
      ) : (
        <View style={styles.none}>
          <Text style={card.text}>Your teacher didn’t write on your pages. What they said is beside your marks.</Text>
          <WorkButton label="See what you handed in" icon="doc" look="small" onPress={onHandIn} />
        </View>
      )}
      <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)}>
        <WindowArea>
          <PageEdges style={styles.screen} edges={['top', 'right', 'bottom', 'left']}>
            <View style={styles.full} accessibilityViewIsModal>
              <Text style={styles.title} accessibilityRole="header">
                {title}
              </Text>
              <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.fullBody}>
                <View style={styles.fullPage}>
                  <Viewer pages={pages} at={at} onAt={setAt} phone={phone} corner={{ icon: 'close', says: 'Close full screen', press: () => setFull(false) }} />
                </View>
              </ScrollView>
            </View>
          </PageEdges>
        </WindowArea>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 48, paddingHorizontal: Space.md, borderBottomWidth: 1, borderBottomColor: Maple.border },
  title: { ...TypeScale.lead, flex: 1, fontWeight: '700', color: Maple.navy },
  problem: { ...TypeScale.meta, paddingHorizontal: Space.md, paddingTop: Space.xs, color: Maple.errorText },
  none: { alignItems: 'flex-start', gap: Space.sm, padding: Space.md },
  viewer: { gap: Space.xs, padding: Space.xs, paddingLeft: Space.sm, paddingBottom: Space.sm },
  sheetRow: { flexDirection: 'row', gap: Space.sm },
  sheetRowPhone: { flexDirection: 'column', gap: Space.xs },
  sheet: { flexGrow: 1, flexShrink: 1, minWidth: 0, aspectRatio: PAGE_RATIO, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle, overflow: 'hidden' },
  scrolled: { flexGrow: 1, justifyContent: 'center' },
  thumbs: { width: 84, flexGrow: 0 },
  thumbsAcross: { flexGrow: 0 },
  thumbList: { gap: Space.sm, paddingTop: Space.sm, alignItems: 'center' },
  thumbListAcross: { paddingTop: 0 },
  thumb: { width: 76, height: 82, borderRadius: Radii.control, borderWidth: 2, borderColor: Maple.border, overflow: 'hidden', backgroundColor: Maple.subtle },
  thumbOn: { borderColor: Maple.blue },
  number: { position: 'absolute', right: 3, bottom: 3, minWidth: 18, alignItems: 'center', borderRadius: Radii.control, backgroundColor: Maple.surface },
  numberOn: { backgroundColor: Maple.blue },
  numberText: { ...TypeScale.meta, fontWeight: '700', color: Maple.navy },
  numberTextOn: { color: Maple.white },
  tools: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs, zIndex: 1 },
  pager: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  square: { width: 30, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  squareBare: { borderWidth: 0 },
  off: { opacity: 0.45 },
  count: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy, fontVariant: ['tabular-nums'] },
  zoom: { flexDirection: 'row', alignItems: 'center' },
  zoomAt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xxs, width: 74, height: 28, borderTopWidth: 1, borderBottomWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  menu: { position: 'absolute', left: 30, bottom: 32, width: 74, paddingVertical: Space.xxs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  menuRow: { minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  menuOn: { backgroundColor: Maple.blueSelected },
  screen: { flex: 1, backgroundColor: Maple.surface },
  full: { flex: 1, padding: Space.md, gap: Space.sm },
  fullBody: { flexGrow: 1, alignItems: 'center' },
  fullPage: { width: '100%', maxWidth: 1180 },
});
