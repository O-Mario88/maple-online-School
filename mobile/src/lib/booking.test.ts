import { parseHandle } from './booking';

describe('parseHandle', () => {
  it('accepts @handles and returns the handle without the @', () => {
    expect(parseHandle('@sarah-kimani')).toBe('sarah-kimani');
  });

  it('rejects anything else', () => {
    expect(parseHandle('sarah-kimani')).toBeNull();
    expect(parseHandle('@')).toBeNull();
    expect(parseHandle('@bad handle!')).toBeNull();
    expect(parseHandle(undefined)).toBeNull();
  });
});
