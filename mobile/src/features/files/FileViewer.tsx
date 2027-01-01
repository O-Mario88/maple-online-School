/**
 * A file of someone's work, open in Maple: a scan's pages or a picture to read and make larger, a recording to play,
 * words to read, and the other files of the same work before and after it. The arrow, and the phone's own Back, return
 * to the page underneath as it was left.
 */
import { type ReactNode, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, Loading, Tap } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { WindowArea } from '@/components/ui/WindowArea';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { downloadPath } from '@/features/learner/exams/apply/documentFiles';
import { PdfPages } from '@/features/learner/reader/PdfPages';
import { PlayButton, Wave } from '@/features/portal/PortalParts';
import { shortDayMonth, timeOfDay } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';
import { useSound } from '@/lib/media/use-sound';
import { toast } from '@/lib/toast';

import { type HeldFile, holdFile } from './held-file';
import type { OpenedFiles, WorkOfFile } from './open-file';

const ZOOMS = [1, 1.5, 2, 3] as const;
const WAVE_BARS = 46;
const nothing = () => undefined;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const keep = (file: WorkOfFile) => void downloadPath(file.path, file.name).catch(() => toast(`Could not save ${file.name}. Please try again.`));

/** In the file's place when it can't be shown. */
function Notice({ icon, title, text, children }: { icon: IconName; title: string; text: string; children: ReactNode }) {
  return (
    <View style={s.middle}>
      <View style={s.card}>
        <View style={s.badge}>
          <Icon name={icon} size={24} color={Maple.blue} />
        </View>
        <Text style={[s.title, s.centre]}>{title}</Text>
        <Text style={[s.small, s.centre]}>{text}</Text>
        {children}
      </View>
    </View>
  );
}

function Zoom({ at, onAt }: { at: number; onAt: (at: number) => void }) {
  return (
    <View style={s.zoom}>
      <Tap label="Make smaller" disabled={at === 0} onPress={() => onAt(at - 1)} style={[s.square, at === 0 && s.off]}>
        <Icon name="minus" size={22} color={Maple.blue} />
      </Tap>
      <View style={s.zoomLine} />
      <Tap label="Make larger" disabled={at === ZOOMS.length - 1} onPress={() => onAt(at + 1)} style={[s.square, at === ZOOMS.length - 1 && s.off]}>
        <Icon name="plus" size={22} color={Maple.blue} />
      </Tap>
    </View>
  );
}

function Pages({ uri, onBroken }: { uri: string; onBroken: () => void }) {
  const [zoom, setZoom] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  return (
    <View style={s.fill}>
      <View style={s.fill}>
        <PdfPages
          url={uri}
          zoom={ZOOMS[zoom]}
          appearance="light"
          goTo={null}
          highlights={[]}
          plain
          search=""
          readAloud={false}
          onLoad={(b) => setPages(b.pages)}
          onError={onBroken}
          onPosition={(p) => setPage(p.page)}
          onSearch={nothing}
          onAction={nothing}
          onReadAloudEnd={nothing}
        />
        <Zoom at={zoom} onAt={setZoom} />
      </View>
      <Text style={[s.small, s.page]} accessibilityLiveRegion="polite">
        {pages > 0 ? `Page ${Math.min(page, pages)} of ${pages}` : 'Opening the pages…'}
      </Text>
    </View>
  );
}

function PictureFile({ uri, name }: { uri: string; name: string }) {
  const [zoom, setZoom] = useState(0);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const size = { width: room.width * ZOOMS[zoom], height: room.height * ZOOMS[zoom] };
  return (
    <View style={s.fill} onLayout={({ nativeEvent: { layout } }) => setRoom({ width: layout.width, height: layout.height })}>
      <ScrollView horizontal nestedScrollEnabled>
        <ScrollView nestedScrollEnabled automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
          <Image source={{ uri }} accessibilityLabel={name} contentFit="contain" style={size} />
        </ScrollView>
      </ScrollView>
      <Zoom at={zoom} onAt={setZoom} />
    </View>
  );
}

function Sound({ uri, voice, addedAt }: { uri: string; voice: string; addedAt?: string | null }) {
  const { status, playing, toggle } = useSound(uri);
  const total = status.duration || 0;
  return (
    <View style={s.middle}>
      <View style={s.card}>
        <View style={s.badge}>
          <Icon name="mic" size={24} color={Maple.blue} />
        </View>
        <View>
          <Text style={[s.title, s.centre]}>{voice}</Text>
          {addedAt ? <Text style={[s.small, s.centre]}>{`Recorded ${shortDayMonth(addedAt)}, ${timeOfDay(addedAt)}`}</Text> : null}
        </View>
        <Wave played={total > 0 ? Math.min(1, status.currentTime / total) : 0} bars={WAVE_BARS} height={60} color={Maple.blue} />
        <View style={s.times}>
          <Text style={s.small}>{clock(status.currentTime)}</Text>
          <Text style={s.small}>{total > 0 ? clock(total) : ''}</Text>
        </View>
        <PlayButton playing={playing} onPress={toggle} size={60} label="the recording" />
      </View>
    </View>
  );
}

/** One file, read when it is turned to and its copy taken away when it is turned from. */
function OneFile({ file, voice, onAgain }: { file: WorkOfFile; voice: string; onAgain: () => void }) {
  const [held, setHeld] = useState<HeldFile | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let here = true;
    let mine: HeldFile | null = null;
    holdFile(file.path).then(
      (f) => {
        if (!here) return f.drop();
        mine = f;
        setHeld(f);
      },
      () => here && setFailed(true),
    );
    return () => {
      here = false;
      mine?.drop();
    };
  }, [file.path]);

  if (failed)
    return (
      <Notice icon="alert" title="This file did not open" text="Check your connection and try again.">
        <Button label="Try again" icon="sync" variant="secondary" onPress={onAgain} />
      </Notice>
    );
  if (!held)
    return (
      <View style={s.middle}>
        <Loading label={`Opening ${file.name}`} />
      </View>
    );
  if (held.kind === 'pages') return <Pages uri={held.uri} onBroken={() => setFailed(true)} />;
  if (held.kind === 'picture') return <PictureFile uri={held.uri} name={file.name} />;
  if (held.kind === 'sound') return <Sound uri={held.uri} voice={voice} addedAt={file.addedAt} />;
  if (held.kind === 'words')
    return (
      <ScrollView style={s.fill} contentContainerStyle={s.paper} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <Text style={s.words} selectable>
          {held.words}
        </Text>
      </ScrollView>
    );
  return (
    <Notice icon="doc" title="Maple can’t show this kind of file" text="Save it to open it in another app.">
      <Button label="Save file" icon="download" variant="secondary" onPress={() => keep(file)} />
    </Notice>
  );
}

function Opened({ files, at: first, about, voice, onClose }: OpenedFiles & { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [at, setAt] = useState(first);
  const [tries, setTries] = useState(0);
  const file = files[at];
  const last = files.length - 1;
  return (
    <View style={s.root} accessibilityViewIsModal>
      <View style={[s.head, { paddingTop: insets.top + Space.xs }]}>
        <Tap label="Back" onPress={onClose} style={s.square}>
          <Icon name="arrowLeft" size={22} color={Maple.blue} />
        </Tap>
        <View style={s.names}>
          <Text style={s.title} numberOfLines={1} accessibilityRole="header">
            {file.name}
          </Text>
          {about ? (
            <Text style={s.small} numberOfLines={1}>
              {about}
            </Text>
          ) : null}
        </View>
        <Tap label={`Save ${file.name}`} onPress={() => keep(file)} style={s.square}>
          <Icon name="download" size={22} color={Maple.blue} />
        </Tap>
      </View>
      <View style={s.fill}>
        <OneFile key={`${file.path} ${tries}`} file={file} voice={voice} onAgain={() => setTries(tries + 1)} />
      </View>
      <View style={[s.foot, { paddingBottom: insets.bottom + Space.sm }]}>
        <Tap label="Previous file" disabled={at === 0} onPress={() => setAt(at - 1)} style={[s.turn, at === 0 && s.off]}>
          <Icon name="chevronLeft" size={20} color={Maple.blue} />
          <Text style={s.turnText}>Previous</Text>
        </Tap>
        <Text style={s.count} accessibilityLiveRegion="polite">{`File ${at + 1} of ${files.length}`}</Text>
        <Tap label="Next file" disabled={at === last} onPress={() => setAt(at + 1)} style={[s.turn, at === last && s.off]}>
          <Text style={s.turnText}>Next</Text>
          <Icon name="chevronRight" size={20} color={Maple.blue} />
        </Tap>
      </View>
    </View>
  );
}

/** The pages, picture, recording or words handed in, over the whole window. Opened by `openWorkFile`. */
export function FileViewer(props: OpenedFiles & { onClose: () => void }) {
  return (
    <Modal visible animationType="slide" onRequestClose={props.onClose} statusBarTranslucent navigationBarTranslucent>
      <WindowArea>
        <Opened {...props} />
      </WindowArea>
    </Modal>
  );
}

const TOUCH = 44;

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Maple.blueSoft },
  fill: { flex: 1, minHeight: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, paddingHorizontal: Space.xs, paddingBottom: Space.xs, backgroundColor: Maple.white, borderBottomWidth: 1, borderBottomColor: Maple.border },
  names: { flex: 1, minWidth: 0 },
  title: { ...TypeScale.cardTitle, color: Maple.navy },
  small: { ...TypeScale.meta, color: Maple.body },
  centre: { textAlign: 'center' },
  square: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.45 },
  middle: { flex: 1, justifyContent: 'center', padding: Space.md },
  card: { alignItems: 'center', gap: Space.md, paddingVertical: Space.xl, paddingHorizontal: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.white },
  badge: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueSoft },
  times: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' },
  zoom: { position: 'absolute', right: Space.lg, bottom: Space.md, flexDirection: 'row', alignItems: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.white },
  zoomLine: { width: 1, height: TOUCH, backgroundColor: Maple.border },
  page: { textAlign: 'center', paddingVertical: Space.xs },
  paper: { padding: Space.md },
  words: { ...TypeScale.body, color: Maple.navy, padding: Space.md, borderRadius: Radii.control, backgroundColor: Maple.white },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, paddingTop: Space.sm, paddingHorizontal: Space.md, backgroundColor: Maple.white, borderTopWidth: 1, borderTopColor: Maple.border },
  turn: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong },
  turnText: { ...TypeScale.button, color: Maple.blue },
  count: { ...TypeScale.button, color: Maple.navy },
});
