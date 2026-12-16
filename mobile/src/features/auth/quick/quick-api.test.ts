import { pollOutcome, typedCode } from './quick-api';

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
});
