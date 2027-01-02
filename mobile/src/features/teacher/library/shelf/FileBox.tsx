/** A file's details, sharing and versions, in a small centred box over the library. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Loading, Tabs } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Space, TypeScale } from '@/constants/maple';
import { toast } from '@/lib/toast';

import { DetailsTab, ShareTab, VersionsTab } from '../InspectorTabs';
import type { TeacherLibraryLive } from '../library-actions';
import type { LibraryFileCard, LibrarySelectedFile } from '../library-data';
import { FileCover } from './FileCover';
import { kindLine, plainTitle } from './shelf-data';

const COVER = { width: 84, height: 120 } as const;
const TABS = [
  { key: 'details', label: 'Details' },
  { key: 'share', label: 'Share' },
  { key: 'versions', label: 'Versions' },
];

interface FileBoxProps {
  /** The file pressed; its box opens at once and its details follow. */
  card: LibraryFileCard;
  /** The details last read, which may still be another file's. */
  file: LibrarySelectedFile;
  live?: TeacherLibraryLive;
  onClose: () => void;
}

export function FileBox({ card, file, live, onClose }: FileBoxProps) {
  const [tab, setTab] = useState('details');
  const here = !live || file.id === card.id;
  // One box at a time: the next one opens as this one goes, as a phone shows only one.
  const instead = (open: () => void) => () => {
    onClose();
    open();
  };
  const acts = live ? { ...live, share: instead(live.share), addVersion: instead(live.addVersion), libraryReview: instead(live.libraryReview), more: instead(live.more) } : undefined;
  return (
    <Sheet visible title="File details" onClose={onClose}>
      <View style={st.top}>
        <FileCover file={card} width={COVER.width} height={COVER.height} />
        <View style={st.words}>
          <Text style={st.title}>{plainTitle(card.title)}</Text>
          <Text style={st.meta}>{`${kindLine(card)} · ${card.date}`}</Text>
        </View>
      </View>
      <Tabs label="File details" items={TABS} active={tab} onChange={setTab} />
      {!here ? <Loading label="Loading its details" /> : tab === 'versions' ? <VersionsTab file={file} live={acts} /> : tab === 'share' ? <ShareTab file={file} live={acts} /> : <DetailsTab file={file} live={acts} />}
      <View style={st.actions}>
        <View style={st.action}>
          <Button block label="Open" onPress={() => (live ? live.open(card.id) : toast('Opened'))} />
        </View>
        <View style={st.action}>
          <Button block label="Share" icon="share" variant="secondary" disabled={!here} onPress={() => (acts ? acts.share() : toast('Share'))} />
        </View>
        <View style={st.action}>
          <Button block label="Download" icon="download" variant="secondary" onPress={() => (live ? live.download(card.id) : toast('Downloaded'))} />
        </View>
        <View style={st.action}>
          <Button block label="More" icon="more" variant="secondary" disabled={!here} onPress={() => (acts ? acts.more() : toast('More'))} />
        </View>
      </View>
    </Sheet>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  words: { flex: 1, minWidth: 0, gap: 4 },
  title: { ...TypeScale.cardTitle, fontSize: 18, lineHeight: 24, color: Maple.navy },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  // Two to a row, so none is left alone on a phone.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, marginTop: Space.xs },
  action: { flexGrow: 1, flexBasis: '46%' },
});
