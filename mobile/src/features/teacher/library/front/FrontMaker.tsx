/**
 * The phone apps: draws the front of each file on the screen that has none yet, one at a time, in a page nobody sees, and
 * keeps it. Web: FrontMaker.web.tsx.
 */
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { localUri } from '@/lib/files/local-file';

import FrontDom from './FrontDom';
import { bytesOf, type FrontMakerProps, frontKey, nextFront } from './waiting';

/** A larger file waits for a computer: drawing it means fetching it, which mobile data pays for. */
const MOST_BYTES = 10 * 1024 * 1024;

export function FrontMaker({ files, save }: FrontMakerProps) {
  const [tried, setTried] = useState<readonly string[]>([]);
  const next = nextFront(files, tried, MOST_BYTES);
  if (!next?.drawFrom) return null;
  const key = frontKey(next);
  const done = () => setTried((t) => [...t, key]);
  const keep = async (picture: string) => {
    try {
      const uri = await localUri(bytesOf(picture).buffer, 'image/jpeg', `front-${key}.jpg`);
      await save(next, { blob: { uri, type: 'image/jpeg' } as unknown as Blob, name: 'front.jpg' });
    } catch {
      // It keeps its drawn cover until the page is next opened.
    }
    done();
  };
  return (
    <View style={st.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <FrontDom key={key} uri={next.drawFrom.uri} mime={next.drawFrom.mime} onDrawn={keep} onFailed={async () => done()} dom={WEB_VIEW} />
    </View>
  );
}

/** As the reader's pages (PdfPages.tsx): on iOS react-native-webview, on Android Expo's own. */
const WEB_VIEW = { useExpoDOMWebView: Platform.OS !== 'ios', mediaPlaybackRequiresUserAction: false, allowsInlineMediaPlayback: true, style: { width: 1, height: 1 } } as const;

const st = StyleSheet.create({ hidden: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0, overflow: 'hidden' } });
