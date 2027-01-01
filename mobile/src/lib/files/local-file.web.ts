/** Web: an address the page can draw or open the file from, for as long as the page is open. */
export async function localUri(bytes: ArrayBuffer, mimeType: string, _name: string): Promise<string> {
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

/** Web: the same address, which the page's own pdf.js can read. */
export const pageAddress = localUri;
