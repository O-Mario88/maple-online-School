import { act, renderHook } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { forgetAfterSignIn, pageOnScreen, signInRanOut, takeAfterSignIn } from './after-sign-in';
import { pageOfLink, useLinksWhileSignedOut } from './links-while-signed-out';

describe('the page a link opens', () => {
  it.each([
    ['exp://127.0.0.1:8152/--/teach/grading/210', '/teach/grading/210'],
    ['maple://learn/assignments/211?tab=submit', '/learn/assignments/211?tab=submit'],
    ['maple:///learn/plan', '/learn/plan'],
    ['https://maple.example/family/academics?tab=grades', '/family/academics?tab=grades'],
    ['exp://127.0.0.1:8152', '/'],
    ['https://maple.example', '/'],
  ])('%s', (url, page) => {
    expect(pageOfLink(url)).toBe(page);
  });
});

describe('a link opened in the phone app by someone signed out', () => {
  let open: (url: string) => void = () => undefined;
  const stop = jest.fn();

  beforeEach(() => {
    forgetAfterSignIn();
    stop.mockClear();
    jest.spyOn(Linking, 'addEventListener').mockImplementation((_type, fn) => {
      open = (url) => fn({ url });
      return { remove: stop } as unknown as ReturnType<typeof Linking.addEventListener>;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('is where signing in goes, and the newest link counts', async () => {
    await renderHook(() => useLinksWhileSignedOut(true));
    await act(() => open('maple://teach/grading/210'));
    await act(() => open('maple://teach/grading/211'));
    expect(takeAfterSignIn()).toBe('/teach/grading/211');
  });

  it('is not kept when the page opens without signing in, or is only Maple itself', async () => {
    await renderHook(() => useLinksWhileSignedOut(true));
    await act(() => open('maple://verify?id=MLP-1'));
    await act(() => open('exp://127.0.0.1:8152'));
    expect(takeAfterSignIn()).toBeNull();
  });

  it('leaves the page where a sign-in ran out first', async () => {
    pageOnScreen('/learn/progress');
    signInRanOut({ kept: false });
    await renderHook(() => useLinksWhileSignedOut(true));
    await act(() => open('maple://teach/grading/210'));
    expect(takeAfterSignIn()).toBe('/learn/progress');
  });

  it('is left to the app once someone is signed in', async () => {
    const view = await renderHook(({ out }: { out: boolean }) => useLinksWhileSignedOut(out), { initialProps: { out: true } });
    await view.rerender({ out: false });
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
