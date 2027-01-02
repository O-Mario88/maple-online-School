/**
 * The page a learner types their work on, drawn in the browser on the web and in a small web view in the phone apps
 * (SolutionDom.tsx). The same page, read-only, is how Preview, Submit and the teacher see the work.
 */
import { type ClipboardEvent, type DragEvent, type KeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Icon } from '@/components/icon';
import { Maple, Pen } from '@/constants/maple';

import { EDITOR_CSS } from './editor-css';
import type { SolutionPageProps } from './editor-props';
import { isOn, leaveEquation, leaveFractionPart, lineAt, lineHere, link, type Mark, pageAddress, put, putFraction, putPicture, putPlain, redo, setLine, toggle, toggleMaths, undo, write } from './page-commands';
import { lineHtml, readLine, readPage, solutionHtml } from './solution-html';
import { type CaretState, SolutionToolbar } from './SolutionToolbar';
import { keepCaret, SymbolsPanel } from './SymbolsPanel';

const MARKS: readonly Mark[] = ['bold', 'italic', 'underline', 'insertUnorderedList', 'insertOrderedList'];
const START: CaretState = { line: 'heading', marks: [] };

const isBlank = (el: HTMLElement | null) => !el || (!el.textContent?.replace(/[\u200B\s]/g, '') && !el.querySelector('figure,.frac,li'));

export function SolutionPage({ solution, finalAnswer, picture, pictureName, editable, full, fills = full, onChange, onFull, onCaret }: SolutionPageProps) {
  const root = useRef<HTMLDivElement>(null);
  const doc = useRef<HTMLDivElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  /** Where the caret last stood in the work, for a tool that takes the keyboard for a moment. */
  const stood = useRef<Range | null>(null);
  const [caret, setCaret] = useState(START);
  const [preview, setPreview] = useState(false);
  const [symbols, setSymbols] = useState(false);
  const [linking, setLinking] = useState(false);
  const [blank, setBlank] = useState({ doc: false, answer: false });
  const typing = editable && !preview;

  // The browser owns what is on the page while it is typed on, so React puts it there once and leaves it alone.
  const [opened] = useState({ solution, finalAnswer });
  const shown = editable ? opened : { solution, finalAnswer };
  useLayoutEffect(() => {
    if (!doc.current || !answer.current) return;
    doc.current.innerHTML = solutionHtml(shown.solution, Pen, picture);
    answer.current.innerHTML = lineHtml(shown.finalAnswer, Pen);
    setBlank({ doc: isBlank(doc.current), answer: isBlank(answer.current) });
  }, [shown.solution, shown.finalAnswer, picture]);

  const changed = useCallback(() => {
    if (!doc.current || !answer.current) return;
    setBlank({ doc: isBlank(doc.current), answer: isBlank(answer.current) });
    onChange(readPage(doc.current, Pen), readLine(answer.current, Pen));
  }, [onChange]);

  useEffect(() => {
    if (!typing) return undefined;
    document.execCommand('defaultParagraphSeparator', false, 'p');
    document.execCommand('styleWithCSS', false, 'false');
    const moved = () => {
      const selection = window.getSelection();
      if (!selection?.rangeCount) return;
      const inWork = [doc.current, answer.current].some((el) => el?.contains(selection.anchorNode));
      if (!inWork) return;
      stood.current = selection.getRangeAt(0).cloneRange();
      const next = { line: lineHere(), marks: MARKS.filter(isOn) };
      const at = onCaret && selection.isCollapsed ? lineAt(selection.getRangeAt(0)) : null;
      if (at) onCaret?.(at.top, at.bottom);
      setCaret((was) => (was.line === next.line && was.marks.join() === next.marks.join() ? was : next));
    };
    document.addEventListener('selectionchange', moved);
    return () => document.removeEventListener('selectionchange', moved);
  }, [typing, onCaret]);

  /** Puts the caret back in the work, at its end when it hasn't been there yet, then does the thing. */
  const act = useCallback(
    (work: () => void) => {
      const selection = window.getSelection();
      const inWork = [doc.current, answer.current].some((el) => el?.contains(selection?.anchorNode ?? null));
      if (!inWork && doc.current && selection) {
        doc.current.focus();
        const range = stood.current?.startContainer.isConnected ? stood.current : document.createRange();
        if (range !== stood.current) {
          range.selectNodeContents(doc.current.lastElementChild ?? doc.current);
          range.collapse(false);
        }
        selection.removeAllRanges();
        selection.addRange(range);
      }
      work();
      changed();
    },
    [changed],
  );

  const parts = useMemo(
    () => [
      { name: 'Fraction', show: '\\frac{a}{b}', press: () => act(() => putFraction(root.current ?? document.body)) },
      { name: 'Raise what I type next', show: 'x^{y}', press: () => act(() => toggle('superscript')) },
      { name: 'Lower what I type next', show: 'x_{y}', press: () => act(() => toggle('subscript')) },
      { name: 'Square root', show: '√x', press: () => act(() => put('√', Pen)) },
      { name: 'Letters as in maths', show: '$xyz$', press: () => act(toggleMaths) },
      { name: 'Equation on its own line', show: '$x$ = …', press: () => act(() => setLine('equation')) },
      ...(picture ? [{ name: `Add ${pictureName}`, show: 'Graph', press: () => act(() => putPicture(solutionHtml(`![${pictureName}](graph)`, Pen, picture))) }] : []),
    ],
    [act, picture, pictureName],
  );

  const keyDown = (e: KeyboardEvent) => {
    const onward = (e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && !e.shiftKey);
    if (!onward) return;
    const inAnswer = answer.current?.contains(e.target as Node);
    if (leaveFractionPart() || (e.key === 'Enter' && !inAnswer && leaveEquation())) {
      e.preventDefault();
      changed();
    } else if (e.key === 'Enter' && inAnswer) {
      e.preventDefault();
    }
  };
  const paste = (e: ClipboardEvent) => {
    e.preventDefault();
    putPlain(e.clipboardData.getData('text/plain'));
  };
  const drop = (e: DragEvent) => e.preventDefault();
  const field = typing ? { contentEditable: true, suppressContentEditableWarning: true, onInput: changed, onKeyDown: keyDown, onPaste: paste, onDrop: drop, role: 'textbox', spellCheck: true } : {};

  return (
    <div className={`mw ${editable ? 'mw-frame' : ''} ${fills ? 'mw-full' : ''}`} ref={root}>
      <style>{EDITOR_CSS}</style>
      {/* The tools stay in view, with the symbols under them, however long the work is. */}
      <div className="mw-top">
        {typing ? (
          <SolutionToolbar
            caret={caret}
            pens={Pen}
            symbols={symbols}
            linking={linking}
            full={full}
            onUndo={() => act(undo)}
            onRedo={() => act(redo)}
            onLine={(kind) => act(() => setLine(kind))}
            onMark={(mark) => act(() => toggle(mark))}
            onPen={(colour) => act(() => write(Pen, colour, Maple.navy))}
            onLink={() => setLinking((o) => !o)}
            onSymbols={() => setSymbols((o) => !o)}
            onPreview={() => setPreview(true)}
            onFull={onFull}
          />
        ) : null}
        {editable && preview ? (
          <div className="mw-bar">
            <span style={{ fontSize: 14, padding: '0 6px' }}>This is how your teacher will see your work.</span>
            <span className="mw-push" />
            <button type="button" className="mw-tool mw-out" onClick={() => setPreview(false)}>
              <Icon name="edit" size={16} color={Maple.navy} />
              Keep writing
            </button>
          </div>
        ) : null}
        {typing && linking ? <LinkForm onLink={(address) => { act(() => link(address)); setLinking(false); }} /> : null}
        {typing && symbols ? <SymbolsPanel parts={parts} pens={Pen} onPut={(text) => act(() => put(text, Pen))} /> : null}
      </div>
      <div className={fills ? 'mw-scroll' : undefined}>
        <div ref={doc} className={`mw-doc ${typing && blank.doc ? 'mw-empty' : ''}`} data-hint="Type your solution here" aria-label={typing ? 'Your solution' : undefined} aria-multiline={typing ? true : undefined} {...field} />
        <div className="mw-answer" hidden={!typing && blank.answer}>
          <strong>
            <Icon name="target" size={20} color={Maple.blue} />
            Final answer:
          </strong>
          <div ref={answer} className={`mw-line ${typing && blank.answer ? 'mw-empty' : ''}`} data-hint="Write your final answer with its units" aria-label={typing ? 'Final answer' : undefined} {...field} />
        </div>
      </div>
    </div>
  );
}

function LinkForm({ onLink }: { onLink: (address: string) => void }) {
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState('');
  const add = () => {
    const address = pageAddress(typed);
    if (address) onLink(address);
    else setProblem('Type the address of a page, such as https://maple.ug.');
  };
  return (
    <div className="mw-link">
      <label htmlFor="mw-address">Page address</label>
      <input id="mw-address" value={typed} inputMode="url" autoCapitalize="none" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
      <button type="button" className="mw-tool mw-out" onMouseDown={keepCaret} onClick={add}>
        Add link
      </button>
      {problem ? <span className="mw-problem" role="alert">{problem}</span> : null}
    </div>
  );
}
