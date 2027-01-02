'use dom';

/** The typed page inside the phone apps: SolutionPage in a small web view. The app's functions reach it as asynchronous calls. */
import type { DOMProps } from 'expo/dom';
import type { CSSProperties } from 'react';

import { unwrapText } from '@/lib/dom-text';
import { useDomTitle } from '@/lib/dom-title';

import type { SolutionPageProps } from './editor-props';
import { SolutionPage } from './SolutionPage';

/** Its words come wrapped, all of them (lib/dom-text). */
export interface SolutionDomProps extends Omit<SolutionPageProps, 'onChange' | 'onFull' | 'onCaret'> {
  readonly onChange: (solution: string, finalAnswer: string) => Promise<void>;
  readonly onFull: () => Promise<void>;
  readonly onCaret: (top: number, bottom: number) => Promise<void>;
  readonly dom?: DOMProps;
}

/** The web view's page has no height of its own, so what fills it is measured from the web view. */
const WEB_VIEW = { height: '100vh' };
/** One that grows with the work can't measure its symbols from the web view's height, which follows them. */
const GROWS = { '--mw-panel': '290px' } as CSSProperties;

export default function SolutionDom({ dom: _dom, onChange, onFull, onCaret, ...page }: SolutionDomProps) {
  useDomTitle('Typed work');
  return (
    <div style={page.fills ? WEB_VIEW : GROWS}>
      <SolutionPage
        {...page}
        solution={unwrapText(page.solution)}
        finalAnswer={unwrapText(page.finalAnswer)}
        picture={unwrapText(page.picture)}
        pictureName={unwrapText(page.pictureName)}
        onChange={(solution, answer) => void onChange(solution, answer)}
        onFull={() => void onFull()}
        onCaret={page.fills ? undefined : (top, bottom) => void onCaret(top, bottom)}
      />
    </div>
  );
}
