/// <reference types="node" />
/**
 * The typed page inside the phone apps. On 1 January 2027 a learner on Android couldn't get past it: its web view kept
 * every drag for itself, and it fills most of the screen, so the page stayed where it was with Submit out of reach.
 */
import vm from 'vm';

import { act, render } from '@testing-library/react-native';
import { Keyboard, Platform, View } from 'react-native';

import { ScrollHost } from '@/components/shell/bring-into-view';
import { unwrapText } from '@/lib/dom-text';

import type { SolutionDomProps } from './SolutionDom';
import { SolutionEditor } from './SolutionEditor';

const mockPage = jest.fn((_props: SolutionDomProps) => null);
jest.mock('./SolutionDom', () => ({ __esModule: true, default: (props: SolutionDomProps) => mockPage(props) }));

const PAGE = { solution: '', finalAnswer: '', picture: '', pictureName: '', onChange: jest.fn(), onFull: jest.fn() };

async function drawn(os: 'android' | 'ios', page: { editable: boolean; full: boolean }) {
  jest.replaceProperty(Platform, 'OS', os);
  mockPage.mockClear();
  await render(<SolutionEditor {...PAGE} {...page} />);
  return mockPage.mock.calls[0][0];
}

afterEach(() => jest.restoreAllMocks());

describe('the typed page on a phone', () => {
  it('leaves a drag to the page on Android, and grows with the work instead of scrolling inside itself', async () => {
    for (const editable of [true, false]) {
      const page = await drawn('android', { editable, full: false });
      expect(page.dom).toMatchObject({ nestedScrollEnabled: false, matchContents: true });
      expect(page.fills).toBe(false);
    }
  });

  it('scrolls inside itself when it fills the screen', async () => {
    const page = await drawn('android', { editable: true, full: true });
    expect(page.dom).not.toHaveProperty('matchContents');
    expect(page.dom).toMatchObject({ nestedScrollEnabled: true });
    expect(page.fills).toBe(true);
  });

  it('keeps its box on an iPhone, where a drag that has nowhere to go inside it moves the page', async () => {
    const page = await drawn('ios', { editable: true, full: false });
    expect(page.dom).not.toHaveProperty('matchContents');
    expect(page.fills).toBe(true);
  });
});

/** What react-native-webview's setInjectedJavaScriptObject does on an iPhone to what a page opens with. */
const asAnIPhoneHandsItOver = (props: object): Record<string, string> => JSON.parse(vm.runInNewContext('`' + JSON.stringify(props) + '`') as string);

describe('what the learner wrote, on an iPhone', () => {
  it.each([
    ['several lines', 'A half is 50 percent.\nA quarter of 80 is 20.'],
    ['quotation marks and a backslash', 'He said "twenty" \\ it\u2019s 20'],
    ['what would be code', '`${(() => { throw new Error("ran"); })()}`'],
    ['signs and letters of every kind', '√x ≤ 20% of £5 — Ŋŋ 😀 \uD83D'],
  ])('reaches the page whole: %s', async (_what, words) => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    mockPage.mockClear();
    await render(<SolutionEditor {...PAGE} solution={words} finalAnswer={words} pictureName={words} editable={false} full={false} />);
    const given = asAnIPhoneHandsItOver(mockPage.mock.calls[0][0]);
    expect([given.solution, given.finalAnswer, given.pictureName].map(unwrapText)).toEqual([words, words, words]);
  });
});

/** What a part of the screen says of itself: where its top is on the glass, and how tall it is. */
const at = (top: number, height = 0) => ({ measureInWindow: (tell: (...where: number[]) => void) => tell(0, top, 400, height) });

describe('the line being written on Android', () => {
  const scrollTo = jest.fn();
  let opened: (() => void) | undefined;
  /** The page shows from 100 to 500 on the glass, scrolled 50 down; the typed page starts 200 down the glass. */
  async function writing() {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(View.prototype as unknown as ReturnType<typeof at>, 'measureInWindow').mockImplementation(at(200).measureInWindow);
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((_name: string, tell: () => void) => {
      opened = tell;
      return { remove: jest.fn() };
    }) as never);
    const page = { ...at(100, 400), scrollTo, getInnerViewRef: () => at(50) };
    mockPage.mockClear();
    await render(
      <ScrollHost.Provider value={{ current: page as never }}>
        <SolutionEditor {...PAGE} editable full={false} />
      </ScrollHost.Provider>,
    );
    return mockPage.mock.calls[0][0].onCaret!;
  }
  beforeEach(() => scrollTo.mockClear());

  it('stays in view as the work grows past the foot of the page', async () => {
    const caret = await writing();
    await act(async () => caret(260, 280));
    expect(scrollTo).not.toHaveBeenCalled();
    await act(async () => caret(320, 340));
    // Its foot is 40 under the page's: the page goes that much further, and a little more.
    expect(scrollTo.mock.calls[0][0].y).toBeGreaterThan(50 + 40);
    expect(scrollTo.mock.calls[0][0].y).toBeLessThan(50 + 40 + 30);
  });

  it('comes back into view when it is above the page', async () => {
    const caret = await writing();
    await act(async () => caret(-140, -120));
    expect(scrollTo.mock.calls[0][0].y).toBeLessThan(50 - 40);
  });

  it('is looked for again once the keyboard has taken its room', async () => {
    jest.useFakeTimers();
    const caret = await writing();
    await act(async () => caret(320, 340));
    scrollTo.mockClear();
    await act(async () => {
      opened?.();
      jest.runAllTimers();
    });
    expect(scrollTo).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});
