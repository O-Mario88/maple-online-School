'use dom';

/** The phone apps' hidden page that draws one file's front (draw-front.ts) and hands it to the app as an address. */
import type { DOMProps } from 'expo/dom';
import { useEffect } from 'react';

import { useDomTitle } from '@/lib/dom-title';

import { drawFront } from './draw-front';

interface FrontDomProps {
  uri: string;
  mime: string;
  onDrawn: (picture: string) => Promise<void>;
  onFailed: () => Promise<void>;
  dom?: DOMProps;
}

export default function FrontDom({ uri, mime, onDrawn, onFailed }: FrontDomProps) {
  useDomTitle('File covers');
  useEffect(() => {
    drawFront(uri, mime).then(onDrawn, onFailed);
    // Once for each file: the app gives this page a new key for the next.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri]);
  return null;
}
