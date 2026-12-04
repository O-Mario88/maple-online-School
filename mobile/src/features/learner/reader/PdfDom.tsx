'use dom';

/**
 * The phone apps' page view: a small web page inside the app (an Expo DOM component) that draws one page
 * of a book Maple holds with pdf.js, as the web reader does. It fills the view's width; at more than 100%
 * the page scrolls sideways inside it.
 */
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import type { DOMProps } from 'expo/dom';

import { Maple } from '@/constants/maple';

import { describe, drawPage, openBook, openError, type PdfDocument } from './pdf-canvas';
import type { PdfLoaded } from './pdf-pages-props';

interface PdfDomProps {
  url: string;
  page: number;
  zoom: number;
  onLoad: (book: PdfLoaded) => Promise<void>;
  onError: (message: string) => Promise<void>;
  dom?: DOMProps;
}

export default function PdfDom({ url, page, zoom, onLoad, onError }: PdfDomProps) {
  const [doc, setDoc] = useState<PdfDocument | null>(null);
  const [width, setWidth] = useState(() => window.innerWidth);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const reported = useRef({ onLoad, onError });
  useEffect(() => {
    reported.current = { onLoad, onError };
  }, [onLoad, onError]);

  useEffect(() => {
    const resize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    let live = true;
    let opened: PdfDocument | null = null;
    openBook(url)
      .then(async (d) => {
        opened = d;
        const loaded = await describe(d);
        if (!live) return;
        setDoc(d);
        void reported.current.onLoad(loaded);
      })
      .catch((e: unknown) => {
        if (live) void reported.current.onError(openError(e));
      });
    return () => {
      live = false;
      void opened?.loadingTask.destroy();
    };
  }, [url]);

  useEffect(() => {
    if (!doc || !canvas.current || width <= 0) return;
    return drawPage(doc, page, canvas.current, width, zoom);
  }, [doc, page, zoom, width]);

  return (
    <div style={frame}>
      <canvas ref={canvas} role="img" aria-label={`Page ${page} of the book`} style={sheet} />
    </div>
  );
}

const frame: CSSProperties = { margin: 0, overflowX: 'auto', overflowY: 'hidden', backgroundColor: Maple.surface };
const sheet: CSSProperties = { display: 'block' };
