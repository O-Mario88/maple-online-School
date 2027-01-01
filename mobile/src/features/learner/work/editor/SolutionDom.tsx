'use dom';

/** The typed page inside the phone apps: SolutionPage in a small web view. The app's functions reach it as asynchronous calls. */
import type { DOMProps } from 'expo/dom';

import type { SolutionPageProps } from './editor-props';
import { SolutionPage } from './SolutionPage';

export interface SolutionDomProps extends Omit<SolutionPageProps, 'onChange' | 'onFull'> {
  readonly onChange: (solution: string, finalAnswer: string) => Promise<void>;
  readonly onFull: () => Promise<void>;
  readonly dom?: DOMProps;
}

/** The web view's page has no height of its own, so what fills it is measured from the web view. */
const WEB_VIEW = { height: '100vh' };

export default function SolutionDom({ dom: _dom, onChange, onFull, ...page }: SolutionDomProps) {
  return (
    <div style={page.fills ? WEB_VIEW : undefined}>
      <SolutionPage {...page} onChange={(solution, answer) => void onChange(solution, answer)} onFull={() => void onFull()} />
    </div>
  );
}
