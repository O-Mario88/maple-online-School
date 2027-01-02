'use dom';

/**
 * The phone apps' page view: a small web page inside the app (an Expo DOM component) that shows a book
 * Maple holds as the web reader does, one column of pages that scrolls (PdfScroll.tsx), drawn with pdf.js.
 * The app's functions reach it as asynchronous calls.
 */
import type { DOMProps } from 'expo/dom';

import { unwrapText } from '@/lib/dom-text';
import { useDomTitle } from '@/lib/dom-title';

import type { PdfPagesProps } from './pdf-pages-props';
import { PdfScroll } from './PdfScroll';

type Async<F> = F extends (...args: infer A) => void ? (...args: A) => Promise<void> : never;

/** PdfPagesProps with its callbacks made asynchronous, as a DOM component's must be, and the words to find wrapped (lib/dom-text). */
export type PdfDomProps = {
  [K in keyof PdfPagesProps]: K extends `on${string}` ? Async<PdfPagesProps[K]> : PdfPagesProps[K];
} & { dom?: DOMProps };

export default function PdfDom({ dom: _dom, ...props }: PdfDomProps) {
  useDomTitle('Pages');
  return <PdfScroll {...props} search={unwrapText(props.search)} />;
}
