/** School approvals' evidence (mockup 19): one file at a time to look at closely, and all of them on a full screen. */
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, ErrorText, Loading, Tap } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { PdfPages } from '@/features/learner/reader/PdfPages';
import { Card, Pill } from '@/features/portal/PortalParts';

import type { Badge as BadgeInput, Evidence } from './schoolApprovals';

const ZOOMS = [1, 1.5, 2, 3] as const;
const FILE_ICON = { picture: 'image', pdf: 'doc', file: 'folder' } as const;
const nothing = () => undefined;

export interface EvidenceLive {
  /** An address this device can draw the file from. */
  fetch: (e: Evidence) => Promise<string>;
  /** Opens the file on its own: a new tab, or the phone's share sheet. */
  open: (e: Evidence) => void;
}

/** A pill in the middle of its row. */
export function Badge({ label, tone, icon }: BadgeInput) {
  return (
    <View>
      <Pill label={label} tone={tone} icon={icon} />
    </View>
  );
}

function CannotDraw({ e, live, children }: { e: Evidence; live?: EvidenceLive; children?: ReactNode }) {
  return (
    <View style={s.tile}>
      <Icon name={FILE_ICON[e.kind]} size={40} color={Maple.blue} />
      <Text style={s.tileText}>{e.name}</Text>
      {children}
      {live ? <Button label="Open file" icon="external" variant="secondary" onPress={() => live.open(e)} /> : null}
    </View>
  );
}

/** The file itself, as large as its room and the zoom make it. */
function Page({ e, zoom, live }: { e: Evidence; zoom: number; live?: EvidenceLive }) {
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [broken, setBroken] = useState(false);
  // Phones hand a PDF to their own viewer; a file of another kind is only ever opened outside.
  const drawn = e.kind === 'picture' || (e.kind === 'pdf' && Platform.OS === 'web');
  const file = useQuery({ queryKey: ['command', 'school-approvals', 'file', e.url], queryFn: () => live?.fetch(e) ?? '', enabled: !!live && !!e.url && drawn, staleTime: Infinity });
  const source = e.picture ?? (file.data ? { uri: file.data } : undefined);
  if (!drawn || broken || (!live && !e.picture)) return <CannotDraw e={e} live={live} />;
  if (file.isError)
    return (
      <CannotDraw e={e}>
        <ErrorText message="Could not open that file." />
        <Button label="Try again" icon="sync" variant="secondary" onPress={() => void file.refetch()} />
      </CannotDraw>
    );
  if (!source) return <Loading label={`Opening ${e.name}`} />;
  if (e.kind === 'pdf' && file.data)
    return (
      <PdfPages url={file.data} zoom={zoom} appearance="light" goTo={null} highlights={[]} plain search="" readAloud={false} onLoad={nothing} onError={() => setBroken(true)} onPosition={nothing} onSearch={nothing} onAction={nothing} onReadAloudEnd={nothing} />
    );
  return (
    <View style={s.fill} onLayout={({ nativeEvent: { layout } }) => setRoom({ width: layout.width, height: layout.height })}>
      <ScrollView horizontal nestedScrollEnabled>
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          <Image source={source} accessibilityLabel={e.name} contentFit="contain" style={{ width: room.width * zoom, height: room.height * zoom }} />
        </ScrollView>
      </ScrollView>
    </View>
  );
}

interface ViewerProps {
  list: readonly Evidence[];
  at: number;
  onAt: (at: number) => void;
  live?: EvidenceLive;
  /** Puts the viewer on the whole screen; without it the viewer already is. */
  onExpand?: () => void;
}

function Viewer({ list, at, onAt, live, onExpand }: ViewerProps) {
  const [zoom, setZoom] = useState(0);
  const e = list[at];
  const go = (next: number) => {
    setZoom(0);
    onAt((next + list.length) % list.length);
  };
  return (
    <View style={[s.viewer, onExpand ? s.viewerCard : s.fill]}>
      <Page key={e.key} e={e} zoom={ZOOMS[zoom]} live={live} />
      <View style={[s.bar, s.barLeft]}>
        {list.length > 1 ? (
          <Tap label="Previous file" onPress={() => go(at - 1)} style={s.barTap} hoverStyle={s.barHover}>
            <Icon name="chevronLeft" size={18} color={Maple.white} />
          </Tap>
        ) : null}
        <Text style={[s.barText, list.length < 2 && s.barAlone]}>{`${at + 1} of ${list.length}`}</Text>
        {list.length > 1 ? (
          <Tap label="Next file" onPress={() => go(at + 1)} style={s.barTap} hoverStyle={s.barHover}>
            <Icon name="chevronRight" size={18} color={Maple.white} />
          </Tap>
        ) : null}
      </View>
      <View style={[s.bar, s.barRight]}>
        <Tap label="Zoom out" disabled={zoom === 0} onPress={() => setZoom(zoom - 1)} style={[s.barTap, zoom === 0 && s.barOff]} hoverStyle={s.barHover}>
          <Icon name="zoomOut" size={18} color={Maple.white} />
        </Tap>
        <Tap label="Zoom in" disabled={zoom === ZOOMS.length - 1} onPress={() => setZoom(zoom + 1)} style={[s.barTap, zoom === ZOOMS.length - 1 && s.barOff]} hoverStyle={s.barHover}>
          <Icon name="zoomIn" size={18} color={Maple.white} />
        </Tap>
        {onExpand ? (
          <Tap label="Full screen" onPress={onExpand} style={s.barTap} hoverStyle={s.barHover}>
            <Icon name="expand" size={18} color={Maple.white} />
          </Tap>
        ) : null}
      </View>
    </View>
  );
}

function FileRow({ e, onPress, on }: { e: Evidence; onPress?: () => void; on?: boolean }) {
  const inside = (
    <>
      <Icon name={FILE_ICON[e.kind]} size={22} color={Maple.navy} />
      <View style={s.fill}>
        <Text style={s.name} numberOfLines={1}>
          {e.name}
        </Text>
        <Text style={s.small} numberOfLines={2}>
          {e.line}
        </Text>
      </View>
      {e.pill ? <Badge {...e.pill} /> : null}
    </>
  );
  if (!onPress) return <View style={s.file}>{inside}</View>;
  return (
    <Tap label={`Show ${e.name}`} selected={on} onPress={onPress} style={[s.file, s.fileTap, on && s.fileOn]} hoverStyle={s.hover}>
      {inside}
    </Tap>
  );
}

export function EvidenceCard({ list, live, phone }: { list: readonly Evidence[]; live?: EvidenceLive; phone?: boolean }) {
  const [picked, setAt] = useState(0);
  const [full, setFull] = useState(false);
  const at = Math.min(picked, list.length - 1);
  return (
    <Card style={s.card}>
      <View style={s.head}>
        <Icon name="image" size={24} color={Maple.navy} />
        <Text style={s.title} accessibilityRole="header">{`Evidence (${list.length})`}</Text>
        {list.length > 0 ? (
          <Tap label="View all evidence" onPress={() => setFull(true)} style={s.all} hoverStyle={s.hover}>
            <Text style={s.allText}>View all</Text>
            <Icon name="external" size={16} color={Maple.blue} />
          </Tap>
        ) : null}
      </View>
      {list.length === 0 ? (
        <Text style={s.none}>There are no new pictures or files in this one.</Text>
      ) : (
        <View style={s.body}>
          <Viewer list={list} at={at} onAt={setAt} live={live} onExpand={() => setFull(true)} />
          <FileRow e={list[at]} />
        </View>
      )}
      {full ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setFull(false)}>
          <View style={s.scrim}>
            <View style={s.sheet} accessibilityViewIsModal>
              <View style={s.head}>
                <Text style={s.title} accessibilityRole="header">{`Evidence (${list.length})`}</Text>
                <Tap label="Close" onPress={() => setFull(false)} style={s.close} hoverStyle={s.hover}>
                  <Icon name="close" size={22} color={Maple.navy} />
                </Tap>
              </View>
              <View style={[s.split, phone && s.splitPhone]}>
                <Viewer list={list} at={at} onAt={setAt} live={live} />
                <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={phone ? s.filesPhone : s.files} contentContainerStyle={s.filesIn}>
                  {list.map((e, i) => (
                    <FileRow key={e.key} e={e} on={i === at} onPress={() => setAt(i)} />
                  ))}
                  {live ? <Button label="Open this file" icon="external" variant="secondary" block onPress={() => live.open(list[at])} /> : null}
                </ScrollView>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </Card>
  );
}

const VIEWER_HEIGHT = 260;
const FILES_WIDTH = 380;

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  card: { padding: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 52, paddingHorizontal: Space.lg, borderBottomWidth: 1, borderBottomColor: Maple.border },
  title: { ...TypeScale.cardTitle, color: Maple.navy, flex: 1 },
  all: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 44, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  allText: { ...TypeScale.button, color: Maple.blue },
  hover: { backgroundColor: Maple.blueSoft },
  none: { ...TypeScale.bodySecondary, color: Maple.body, padding: Space.lg },
  body: { padding: Space.md, paddingBottom: Space.sm, gap: Space.sm },
  viewerCard: { height: VIEWER_HEIGHT },
  viewer: { overflow: 'hidden', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.blueSoft },
  bar: { position: 'absolute', bottom: Space.xs, flexDirection: 'row', alignItems: 'center', borderRadius: Radii.control, backgroundColor: Overlay.blackA70 },
  barLeft: { left: Space.xs },
  barRight: { right: Space.xs },
  barTap: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control },
  barHover: { backgroundColor: Overlay.blackA45 },
  barOff: { opacity: 0.45 },
  barText: { ...TypeScale.label, color: Maple.white },
  barAlone: { paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  tile: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.xs, padding: Space.md, paddingBottom: Space.xxxl },
  tileText: { ...TypeScale.button, color: Maple.navy, textAlign: 'center' },
  file: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 48 },
  fileTap: { padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  fileOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.borderStrong },
  name: { ...TypeScale.button, color: Maple.navy },
  small: { ...TypeScale.meta, color: Maple.body },
  scrim: { flex: 1, padding: Space.md, backgroundColor: Overlay.blackA60 },
  sheet: { flex: 1, overflow: 'hidden', borderRadius: Radii.panel, backgroundColor: Maple.white },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control },
  split: { flex: 1, minHeight: 0, flexDirection: 'row', gap: Space.md, padding: Space.md },
  splitPhone: { flexDirection: 'column' },
  files: { flexGrow: 0, width: FILES_WIDTH },
  filesPhone: { flexGrow: 0, maxHeight: VIEWER_HEIGHT },
  filesIn: { gap: Space.xs },
});
