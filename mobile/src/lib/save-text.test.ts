import { Platform, Share } from 'react-native';

import { copyText, shareText } from './save-text';
import { currentToast } from './toast';

const nav = globalThis as unknown as { navigator: { clipboard?: { writeText: jest.Mock } } };
const share = jest.spyOn(Share, 'share');

// Acceptance audit A100: a browser that cannot share dropped the failure, so the button did nothing and said nothing.
describe('sharing', () => {
  const os = Platform.OS;
  beforeAll(() => {
    Platform.OS = 'web';
    if (!nav.navigator) Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  });
  afterAll(() => {
    Platform.OS = os;
  });
  const clipboard = (writeText?: jest.Mock) => Object.defineProperty(nav.navigator, 'clipboard', { value: writeText && { writeText }, configurable: true });

  it('copies the message and says so where the browser cannot share', async () => {
    share.mockRejectedValueOnce(new Error('not supported'));
    const write = jest.fn(async () => undefined);
    clipboard(write);
    await shareText('A link');
    expect(write).toHaveBeenCalledWith('A link');
    expect(currentToast()).toMatch(/^Copied/);
  });

  it('says what to do when it can neither share nor copy', async () => {
    share.mockRejectedValueOnce(new Error('not supported'));
    clipboard(undefined);
    await shareText('A link');
    expect(currentToast()).toMatch(/copy it yourself/);
    expect(await copyText('A link')).toBe(false);
  });

  it('copies nothing when the person closed the share sheet', async () => {
    share.mockRejectedValueOnce(Object.assign(new Error('closed'), { name: 'AbortError' }));
    const write = jest.fn(async () => undefined);
    clipboard(write);
    await shareText('A link');
    expect(write).not.toHaveBeenCalled();
  });
});
