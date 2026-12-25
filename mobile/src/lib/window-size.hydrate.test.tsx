/**
 * Hydration of a web page (audit D-11). The server draws each page at width 0. A part of the page whose code arrives
 * after the rest (each route is its own file on the web) still hydrates against the server's HTML, so it too must
 * draw first at width 0, even though the rest of the page already switched to the real width.
 */
import { JSDOM } from 'jsdom';
import { act, lazy, type ReactElement, Suspense } from 'react';
import { renderToString } from 'react-dom/server';
import { Dimensions } from 'react-native';

import { windowSizeHook } from './window-size';

const REAL = { width: 1280, height: 800, scale: 1, fontScale: 1 };

function Width({ label, useSize }: { label: string; useSize: () => { width: number } }): ReactElement {
  return <span>{`${label} ${useSize().width}`}</span>;
}

// The app's tests run in React Native's environment; hydration needs a browser document, so this file brings its own.
const dom = new JSDOM('<!DOCTYPE html><body></body>');
const g = globalThis as Record<string, unknown>;
for (const key of ['document', 'navigator', 'HTMLElement', 'HTMLIFrameElement', 'Node', 'Event']) {
  g[key] = (dom.window as unknown as Record<string, unknown>)[key];
}
g.IS_REACT_ACT_ENVIRONMENT = true;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { hydrateRoot } = require('react-dom/client') as typeof import('react-dom/client');

describe('a web page hydrating', () => {
  beforeEach(() => {
    jest.spyOn(Dimensions, 'get').mockReturnValue(REAL);
  });
  afterEach(() => jest.restoreAllMocks());

  it('matches the server in a part whose code arrives late, then shows the real width', async () => {
    const useSize = windowSizeHook(true);
    let arrive: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => (arrive = resolve));
    const Late = lazy(async () => {
      await ready;
      return { default: () => <Width label="late" useSize={useSize} /> };
    });
    const Page = ({ late }: { late: ReactElement }) => (
      <div>
        <Width label="top" useSize={useSize} />
        <Suspense fallback={null}>{late}</Suspense>
      </div>
    );
    const html = renderToString(<Page late={<Width label="late" useSize={() => ({ width: 0 })} />} />);
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.appendChild(container);

    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <Page late={<Late />} />, { onRecoverableError: (e) => errors.push(e) });
    });
    await act(async () => {
      arrive();
      await ready;
    });

    expect(errors).toEqual([]);
    expect(container.textContent).toBe('top 1280late 1280');
  });
});
