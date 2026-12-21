/** The Σ panel under the toolbar: ready-made parts of maths, then the signs of each subject. */
import { useState } from 'react';

import { lineHtml, type Pens } from './solution-html';
import { SYMBOLS } from './symbols';

export interface Part {
  readonly name: string;
  /** What the button shows, in the marks of solution-text.ts. */
  readonly show: string;
  readonly press: () => void;
}

/** Pressing a button must not take the caret out of the work. */
export const keepCaret = (e: { preventDefault: () => void }) => e.preventDefault();

function Key({ name, show, pens, onPress }: { name: string; show: string; pens: Pens; onPress: () => void }) {
  return (
    <button type="button" className="mw-key" title={name} aria-label={name} onMouseDown={keepCaret} onClick={onPress}>
      {/* The marks are Maple's own (symbols.ts), and are escaped by lineHtml. */}
      <span aria-hidden dangerouslySetInnerHTML={{ __html: lineHtml(show, pens).replace(/ contenteditable="(true|false)"/g, '') }} />
    </button>
  );
}

export function SymbolsPanel({ parts, pens, onPut }: { parts: readonly Part[]; pens: Pens; onPut: (text: string) => void }) {
  const [subject, setSubject] = useState(SYMBOLS[0].name);
  const chosen = SYMBOLS.find((s) => s.name === subject) ?? SYMBOLS[0];
  return (
    <div className="mw-panel" id="mw-symbols">
      <div className="mw-subjects" role="tablist" aria-label="Symbols by subject">
        {SYMBOLS.map((s) => (
          <button key={s.name} type="button" role="tab" aria-selected={s.name === subject} className="mw-subject" onMouseDown={keepCaret} onClick={() => setSubject(s.name)}>
            {s.name}
          </button>
        ))}
      </div>
      <div className="mw-group">Build</div>
      <div className="mw-keys">
        {parts.map((p) => (
          <Key key={p.name} name={p.name} show={p.show} pens={pens} onPress={p.press} />
        ))}
      </div>
      {chosen.groups.map((g) => (
        <div key={g.title} role="group" aria-label={g.title}>
          <div className="mw-group">{g.title}</div>
          <div className="mw-keys">
            {g.keys.map((k) => (
              <Key key={k.show} name={k.name} show={k.show} pens={pens} onPress={() => onPut(k.put ?? k.show)} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
