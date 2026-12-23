import { deviceLabel, pollOutcome, scannedCode, typedCode } from './quick-api';

describe('quick sign-in', () => {
  it('reads what a poll answered', () => {
    expect(pollOutcome(200)).toBe('signedIn');
    expect(pollOutcome(202)).toBe('waiting');
    expect(pollOutcome(410)).toBe('expired');
    expect(pollOutcome(404)).toBe('expired');
    expect(pollOutcome(500)).toBe('failed');
  });

  it('reads a code however it was typed, and says when it is not one', () => {
    expect(typedCode(' mpl-4k7q ')).toBe('MPL-4K7Q');
    expect(typedCode('4K7Q')).toBe('MPL-4K7Q');
    expect(typedCode('MPL 4K7Q')).toBe('MPL-4K7Q');
    expect(typedCode('MPL-4K7')).toBeNull();
    expect(typedCode('MPL-4K0Q')).toBeNull();
  });

  it('reads the code a phone scanned, and takes nothing else: no link, no bare letters', () => {
    expect(scannedCode('MPL-4K7Q')).toBe('MPL-4K7Q');
    expect(scannedCode(' MPL-4K7Q\n')).toBe('MPL-4K7Q');
    expect(scannedCode('4K7Q')).toBeNull();
    expect(scannedCode('https://maple.example/more?code=MPL-4K7Q')).toBeNull();
    expect(scannedCode('hello there')).toBeNull();
  });

  it('names the computer from its browser, for the card that shows the code', () => {
    expect(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toBe('Chrome on a Mac');
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0')).toBe('Edge on a Windows computer');
    expect(deviceLabel('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toBe('Chrome on a Chromebook');
    expect(deviceLabel('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15')).toBe('Safari on a Mac');
    expect(deviceLabel('')).toBe('This device');
  });
});
