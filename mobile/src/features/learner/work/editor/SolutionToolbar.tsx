/** The typed page's toolbar, in the order of Edwin's reference, with the pens beside Underline. */
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import { type Colour, COLOURS } from '@/lib/solution-text';

import { LINE_NAMES, type LineKind, type Mark } from './page-commands';
import type { Pens } from './solution-html';
import { keepCaret } from './SymbolsPanel';

const PEN_NAMES: Readonly<Record<Colour, string>> = { blue: 'Blue', red: 'Red', green: 'Green', orange: 'Orange', purple: 'Purple', grey: 'Grey' };
const LINES = Object.keys(LINE_NAMES) as LineKind[];

/** How the writing at the caret is set. */
export interface CaretState {
  readonly line: LineKind;
  readonly marks: readonly Mark[];
}

export interface ToolbarProps {
  readonly caret: CaretState;
  readonly pens: Pens;
  readonly symbols: boolean;
  readonly linking: boolean;
  readonly full: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onLine: (kind: LineKind) => void;
  readonly onMark: (mark: Mark) => void;
  readonly onPen: (colour: Colour | null) => void;
  readonly onLink: () => void;
  readonly onSymbols: () => void;
  readonly onPreview: () => void;
  readonly onFull: () => void;
}

export function Tool({ icon, name, onPress, pressed, expanded, controls, children }: { icon?: IconName; name: string; onPress: () => void; pressed?: boolean; expanded?: boolean; controls?: string; children?: ReactNode }) {
  return (
    <button type="button" className="mw-tool" title={name} aria-label={name} aria-pressed={pressed} aria-expanded={expanded} aria-controls={expanded ? controls : undefined} onMouseDown={keepCaret} onClick={onPress}>
      {icon ? <Icon name={icon} size={17} color={Maple.navy} /> : null}
      {children}
    </button>
  );
}

/** A button with a short list under it, which closes on a choice, Escape or a press elsewhere. */
function Menu({ name, className = '', button, children }: { name: string; className?: string; button: ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: MouseEvent) => {
      if (!holder.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <span className="mw-holder" ref={holder}>
      <button type="button" className={`mw-tool ${className}`} title={name} aria-label={name} aria-haspopup="menu" aria-expanded={open} onMouseDown={keepCaret} onClick={() => setOpen((o) => !o)}>
        {button}
        <Icon name="chevronDown" size={14} color={Maple.navy} />
      </button>
      {open ? (
        <span className="mw-menu" role="menu" aria-label={name} style={{ top: '100%', left: 0 }}>
          {children(() => setOpen(false))}
        </span>
      ) : null}
    </span>
  );
}

function Choice({ onPress, chosen, children }: { onPress: () => void; chosen?: boolean; children: ReactNode }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={Boolean(chosen)} aria-pressed={chosen} className="mw-tool" onMouseDown={keepCaret} onClick={onPress}>
      {children}
    </button>
  );
}

const Rule = () => <span className="mw-rule" aria-hidden />;

export function SolutionToolbar(p: ToolbarProps) {
  const on = (mark: Mark) => p.caret.marks.includes(mark);
  return (
    <div className="mw-bar" role="toolbar" aria-label="Writing tools">
      <Tool icon="undo" name="Undo" onPress={p.onUndo} />
      <Tool icon="redo" name="Redo" onPress={p.onRedo} />
      <Rule />
      <Menu name={`Style: ${LINE_NAMES[p.caret.line]}`} className="mw-kind" button={LINE_NAMES[p.caret.line]}>
        {(close) =>
          LINES.map((kind) => (
            <Choice key={kind} chosen={p.caret.line === kind} onPress={() => { p.onLine(kind); close(); }}>
              {LINE_NAMES[kind]}
            </Choice>
          ))
        }
      </Menu>
      <Rule />
      <Tool icon="bold" name="Bold" pressed={on('bold')} onPress={() => p.onMark('bold')} />
      <Tool icon="italic" name="Italic" pressed={on('italic')} onPress={() => p.onMark('italic')} />
      <Tool icon="underline" name="Underline" pressed={on('underline')} onPress={() => p.onMark('underline')} />
      <Menu name="Font colour" button={<span className="mw-pen">A<i style={{ background: p.pens.red }} /></span>}>
        {(close) => (
          <>
            <Choice onPress={() => { p.onPen(null); close(); }}>
              <span className="mw-swatch" style={{ background: Maple.navy }} />
              Black
            </Choice>
            {COLOURS.map((c) => (
              <Choice key={c} onPress={() => { p.onPen(c); close(); }}>
                <span className="mw-swatch" style={{ background: p.pens[c] }} />
                {PEN_NAMES[c]}
              </Choice>
            ))}
          </>
        )}
      </Menu>
      <Rule />
      <Tool icon="listBullet" name="Bulleted list" pressed={on('insertUnorderedList')} onPress={() => p.onMark('insertUnorderedList')} />
      <Tool icon="listNumber" name="Numbered list" pressed={on('insertOrderedList')} onPress={() => p.onMark('insertOrderedList')} />
      <Rule />
      <Tool icon="link" name="Link" expanded={p.linking} onPress={p.onLink} />
      <Rule />
      <Tool icon="sigma" name="Symbols" expanded={p.symbols} controls="mw-symbols" onPress={p.onSymbols}>
        <Icon name="chevronDown" size={14} color={Maple.navy} />
      </Tool>
      <Rule />
      <span className="mw-push" />
      <button type="button" className="mw-tool mw-out" aria-label="Preview" title="Preview" onClick={p.onPreview}>
        <Icon name="eye" size={16} color={Maple.navy} />
        <span className="mw-word">Preview</span>
      </button>
      <Rule />
      <Tool icon={p.full ? 'shrink' : 'expand'} name={p.full ? 'Leave full screen' : 'Full screen'} onPress={p.onFull} />
    </div>
  );
}
