/**
 * What the toolbar does to the typed page. It all goes through the browser's own editing commands, so Undo and Redo
 * take back a symbol or a fraction as they do a letter.
 */
import { type Colour, isPage } from '@/lib/solution-text';

import { lineHtml, MATHS, type Pens } from './solution-html';

const ZERO = '\u200B';

export type LineKind = 'title' | 'heading' | 'text' | 'equation';
const LINE_TAG: Readonly<Record<LineKind, string>> = { title: 'h1', heading: 'h2', text: 'p', equation: 'pre' };
export const LINE_NAMES: Readonly<Record<LineKind, string>> = { title: 'Heading 1', heading: 'Heading 2', text: 'Normal', equation: 'Equation' };

const run = (command: string, value?: string) => document.execCommand(command, false, value);

export const undo = () => run('undo');
export const redo = () => run('redo');

export type Mark = 'bold' | 'italic' | 'underline' | 'insertUnorderedList' | 'insertOrderedList' | 'superscript' | 'subscript';
export const toggle = (mark: Mark) => run(mark);
export const isOn = (mark: Mark): boolean => document.queryCommandState(mark);

export const setLine = (kind: LineKind) => run('formatBlock', LINE_TAG[kind]);

const elementAt = (node: Node | null): HTMLElement | null => (node instanceof HTMLElement ? node : (node?.parentElement ?? null));
const near = (selector: string) => elementAt(window.getSelection()?.anchorNode ?? null)?.closest<HTMLElement>(selector) ?? null;

export function lineHere(): LineKind {
  const tag = near('h1,h2,pre,p')?.tagName.toLowerCase();
  return (Object.keys(LINE_TAG) as LineKind[]).find((k) => LINE_TAG[k] === tag) ?? 'text';
}

/** Where the caret's line is, from the top of the page. An empty line has no letters to measure, so its own box is. */
export function lineAt(caret: Range): { top: number; bottom: number } | null {
  const letters = caret.getClientRects()[0];
  const at = letters?.height ? letters : elementAt(caret.startContainer.childNodes[caret.startOffset] ?? caret.startContainer)?.getBoundingClientRect();
  return at ? { top: at.top + window.scrollY, bottom: at.bottom + window.scrollY } : null;
}

export const write = (pens: Pens, colour: Colour | null, body: string) => run('foreColor', colour ? pens[colour] : body);

/** Letters as they are written in maths, or back to ordinary writing. */
export function toggleMaths() {
  const on = Boolean(near(`font[face="${MATHS}"]`));
  run('fontName', on ? 'Inter' : MATHS);
}

/** Puts in text with its marks. A caret after a raised or lowered figure goes back to the line. */
export function put(text: string, pens: Pens) {
  if (!/[\\*_$^{}[\]]/.test(text)) {
    run('insertText', text);
    return;
  }
  run('insertHTML', `${lineHtml(text, pens)}${ZERO}`);
  if (near('sup,sub')) {
    if (near('sup')) run('superscript');
    if (near('sub')) run('subscript');
  }
}

const caretIn = (el: Element) => {
  if (el instanceof HTMLElement) el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
};

/** A fraction with its top ready to type in. */
export function putFraction(root: HTMLElement) {
  const before = new Set(root.querySelectorAll('.frac'));
  run('insertHTML', `${ZERO}<span class="frac" contenteditable="false"><span class="num" contenteditable="true">${ZERO}</span><span class="den" contenteditable="true">${ZERO}</span></span>${ZERO}`);
  const added = [...root.querySelectorAll('.frac')].find((f) => !before.has(f));
  const top = added?.querySelector('.num');
  if (top) caretIn(top);
}

/** Enter and Tab go from a fraction's top to its foot, then on along the line. True when it was in a fraction. */
export function leaveFractionPart(): boolean {
  const part = near('.num,.den');
  if (!part) return false;
  const foot = part.classList.contains('num') ? part.parentElement?.querySelector('.den') : null;
  if (foot) {
    caretIn(foot);
    return true;
  }
  const frac = part.closest('.frac');
  const editor = frac?.parentElement?.closest<HTMLElement>('[contenteditable=true]');
  if (!frac || !editor) return false;
  editor.focus();
  const range = document.createRange();
  range.setStartAfter(frac);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return true;
}

/** An equation is one line: Enter after it starts an ordinary one. */
export function leaveEquation(): boolean {
  if (!near('pre')) return false;
  run('insertParagraph');
  setLine('text');
  return true;
}

/** The address as a page's, or null when it isn't one. */
export function pageAddress(typed: string): string | null {
  const address = /^https?:\/\//i.test(typed.trim()) ? typed.trim() : `https://${typed.trim()}`;
  return isPage(address) && /\.[a-z]{2,}/i.test(address) ? address : null;
}

export function link(address: string) {
  if (window.getSelection()?.isCollapsed === false) run('createLink', address);
  else run('insertHTML', `<a href="${address.replace(/&/g, '&amp;').replace(/"/g, '%22')}">${address.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a>${ZERO}`);
}

export function putPicture(html: string) {
  run('insertHTML', `${html}<p><br></p>`);
}

/** Only words come in from outside; what they looked like elsewhere stays there. */
export function putPlain(text: string) {
  run('insertText', text.replace(/\r\n?/g, '\n'));
}
