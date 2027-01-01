/** Which devices are the phone apps: an iPhone or an Android phone, never a tablet, an iPad showing the iPhone app, or the web. */
import { usePhoneApp } from './phone-app.web';
import { isPhoneApp } from './phone-device';

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 800, height: 1280 };

test.each([
  ['an iPhone', { os: 'ios', isPad: false, modelId: 'iPhone17,3', screen: PHONE }, true],
  ['an iPad', { os: 'ios', isPad: true, modelId: 'iPad13,4', screen: TABLET }, false],
  ['an iPad showing the iPhone app at a phone’s size', { os: 'ios', isPad: false, modelId: 'iPad13,4', screen: PHONE }, false],
  ['an Android phone', { os: 'android', isPad: false, modelId: null, screen: { width: 412, height: 915 } }, true],
  ['an Android phone on its side', { os: 'android', isPad: false, modelId: null, screen: { width: 915, height: 412 } }, true],
  ['an Android tablet, however narrow its window is', { os: 'android', isPad: false, modelId: null, screen: TABLET }, false],
  ['a computer', { os: 'macos', isPad: false, modelId: null, screen: TABLET }, false],
] as const)('%s', (_name, device, phone) => {
  expect(isPhoneApp(device)).toBe(phone);
});

test('the web is never a phone app, at any width', () => {
  expect(usePhoneApp()).toBe(false);
});
