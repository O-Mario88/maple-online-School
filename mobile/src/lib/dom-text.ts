/**
 * What a person wrote, on its way to a page drawn inside the phone apps (an Expo DOM component). The iPhone's web view
 * puts what the page opens with between backquotes, as JavaScript: a line break or a quotation mark in it left the page
 * blank, and ${…} in it would have run. Wrapped, it is letters, figures and % signs only.
 */
export const wrapText = (text: string): string => encodeURIComponent(JSON.stringify(text));

export const unwrapText = (wrapped: string): string => JSON.parse(decodeURIComponent(wrapped)) as string;
