/**
 * The window size every screen reads (audit D-11). The web build renders each page on the server, where there is
 * no window (width 0); a browser that hydrated with its real width drew a different page and React threw #418.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';

import { act, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { Dimensions, Text } from 'react-native';

import { windowSizeHook } from './window-size';

const REAL = { width: 1280, height: 800, scale: 1, fontScale: 1 };
let mockNow = REAL;
let mockChange: () => void = () => undefined;

function widthOf(os: 'web' | 'ios') {
  const useSize = windowSizeHook(os === 'web');
  return function Width({ label }: { label: string }): ReactElement {
    return <Text>{`${label} ${useSize().width}`}</Text>;
  };
}

describe('useWindowDimensions', () => {
  beforeEach(() => {
    mockNow = REAL;
    jest.spyOn(Dimensions, 'get').mockImplementation(() => mockNow);
    jest.spyOn(Dimensions, 'addEventListener').mockImplementation((_type, handler) => {
      mockChange = handler as () => void;
      return { remove: () => undefined };
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('draws a web page on the server at width 0, as react-native-web does there', () => {
    const Width = widthOf('web');
    expect(renderToString(<Width label="page" />)).toContain('page 0');
  });

  it('gives a screen opened in the browser the real size at once', async () => {
    const Width = widthOf('web');
    await render(<Width label="next" />);
    expect(screen.getByText('next 1280')).toBeTruthy();
  });

  it('always gives the real size on a phone or tablet app', async () => {
    const Width = widthOf('ios');
    await render(<Width label="app" />);
    expect(screen.getByText('app 1280')).toBeTruthy();
  });

  it('redraws when the window changes size', async () => {
    const Width = widthOf('web');
    await render(<Width label="page" />);
    await act(async () => {
      mockNow = { ...REAL, width: 390 };
      mockChange();
    });
    expect(screen.getByText('page 390')).toBeTruthy();
  });
});

describe('every screen', () => {
  it("reads the window size through this hook, never straight from react-native", () => {
    const src = path.resolve(__dirname, '..');
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const file = path.join(dir, name);
        if (statSync(file).isDirectory()) return files(file);
        return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [file] : [];
      });
    const direct = files(src)
      .filter((f) => !f.endsWith(`${path.sep}window-size.ts`))
      .filter((f) => /import\s*\{[^}]*\buseWindowDimensions\b[^}]*\}\s*from\s*'react-native'/.test(readFileSync(f, 'utf8')))
      .map((f) => path.relative(src, f));
    expect(direct).toEqual([]);
  });
});
