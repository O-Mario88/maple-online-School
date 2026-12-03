/**
 * The phone apps can't draw a PDF's pages yet: that needs a native PDF view in a development build
 * (mobile/eas.json). Until then a book Maple holds opens from the reader's button there; the web draws
 * its pages (PdfPages.web.tsx).
 */
import type { PdfPagesProps } from './pdf-pages-props';

/** Whether this build draws a book's pages inside Maple's reader. */
export const PDF_IN_APP = false;

export function PdfPages(_: PdfPagesProps): null {
  return null;
}
